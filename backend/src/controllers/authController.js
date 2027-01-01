const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Tenant = require('../models/Tenant');
const Settings = require('../models/Settings');
const { PERMISSIONS, PERMISSION_GROUPS, DEFAULT_ROLES } = require('../config/permissions');
const { createAuditLog } = require('../middleware/audit');
const { cookieOptions } = require('../config/env');
const { runWithTenant } = require('../utils/tenantContext');
const { shopLoginBlocked, assertUserLimit, subscriptionSnapshot } = require('../services/planService');
const { industryProfile } = require('../config/industry');
const { cacheDelPattern } = require('../utils/cache');

function sanitizePermissions(raw) {
  if (!Array.isArray(raw)) return null;
  const seen = new Set();
  const clean = [];
  for (const p of raw) {
    if (typeof p === 'string' && Object.prototype.hasOwnProperty.call(PERMISSIONS, p) && !seen.has(p)) {
      seen.add(p);
      clean.push(p);
    }
  }
  return clean;
}

function samePermissionSet(a, b) {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((p) => setA.has(p));
}

const WEAK_PASSWORDS = new Set(['admin123', 'password', '123456', 'nepatronix', 'changeme']);

const generateToken = (user) => {
  return jwt.sign(
    { id: user._id, tenantId: user.tenantId || null, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
};

function isWeakPassword(password) {
  const value = String(password || '').trim().toLowerCase();
  return WEAK_PASSWORDS.has(value);
}

async function authPayload(user, tenant) {
  const roleConfig = DEFAULT_ROLES[user.role];
  const mustChangePassword = Boolean(user.mustChangePassword);
  let companyName = tenant?.name || null;
  if (user.role !== 'platform_admin' || tenant) {
    try {
      const settings = await Settings.findOne().select('companyName').lean();
      if (settings?.companyName) companyName = settings.companyName;
    } catch {
      // keep tenant name
    }
  }
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    tenantId: user.tenantId || tenant?._id || null,
    tenantName: tenant?.name || null,
    tenantSlug: tenant?.slug || null,
    tenantStatus: tenant?.status || null,
    companyName,
    mustChangePassword,
    permissions: user.permissions?.length ? user.permissions : roleConfig?.permissions || [],
    landingPage: mustChangePassword ? '/change-password' : (roleConfig?.landingPage || '/dashboard'),
    subscription: tenant ? await subscriptionSnapshot(tenant) : null,
    ...industryProfile(tenant),
  };
}

exports.register = async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').toLowerCase().trim();
    const password = String(req.body.password || '');
    const phone = req.body.phone != null ? String(req.body.phone).trim() : '';
    const role = String(req.body.role || 'sales_staff').trim();

    if (!name) {
      return res.status(400).json({ success: false, message: 'Name is required.' });
    }
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email is required.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
    }
    if (!DEFAULT_ROLES[role] || role === 'platform_admin') {
      return res.status(400).json({ success: false, message: 'Invalid role selected.' });
    }
    if (role === 'super_admin' && req.user?.role !== 'super_admin') {
      return res.status(403).json({ success: false, message: 'Only Super Admin can create another Super Admin.' });
    }

    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(400).json({ success: false, message: 'Email already registered.' });
    }

    if (req.tenant) {
      await assertUserLimit(req.tenant);
    }

    const requestedPermissions = sanitizePermissions(req.body.permissions);
    const defaultPerms = DEFAULT_ROLES[role]?.permissions || [];
    const customPermissions =
      requestedPermissions && !samePermissionSet(requestedPermissions, defaultPerms)
        ? requestedPermissions
        : [];

    const user = await User.create({
      name,
      email,
      password,
      phone,
      role,
      permissions: customPermissions,
      tenantId: req.tenantId,
    });

    await createAuditLog(
      req.user._id,
      'create',
      'user',
      user._id,
      null,
      { email: user.email, role: user.role, customPermissions: customPermissions.length > 0 },
      req
    );

    res.status(201).json({
      success: true,
      message: 'User created.',
      data: await authPayload(user, req.tenant),
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email })
      .select('+password name email role permissions isActive failedLoginAttempts lockUntil tenantId mustChangePassword');
    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    if (!user.isActive) {
      return res.status(401).json({ success: false, message: 'User not found or inactive.' });
    }

    if (user.isLocked()) {
      return res.status(423).json({ success: false, message: 'Account locked. Try again later.' });
    }

    let tenant = null;
    if (user.role !== 'platform_admin') {
      if (!user.tenantId) {
        return res.status(403).json({ success: false, message: 'Account is not linked to a shop.' });
      }
      tenant = await Tenant.findById(user.tenantId).lean();
      const blocked = shopLoginBlocked(tenant);
      if (blocked.blocked) {
        return res.status(403).json({ success: false, message: blocked.message });
      }
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      const failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
      const failedUpdate = { failedLoginAttempts };
      if (failedLoginAttempts >= 5) {
        failedUpdate.lockUntil = new Date(Date.now() + 30 * 60 * 1000);
      }
      User.updateOne({ _id: user._id }, { $set: failedUpdate }).catch(() => {});
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const token = generateToken(user);
    const now = new Date();
    const storedHash = user.password;

    User.updateOne(
      { _id: user._id },
      {
        $set: { failedLoginAttempts: 0, lastLogin: now },
        $unset: { lockUntil: 1 },
        $push: {
          loginHistory: {
            $each: [{ ip: req.ip, device: req.headers['user-agent'], timestamp: now }],
            $slice: -20,
          },
        },
      }
    ).catch(() => {});

    createAuditLog(user._id, 'login', 'user', user._id, null, null, req);

    setImmediate(async () => {
      try {
        const bcrypt = require('bcryptjs');
        if (storedHash && bcrypt.getRounds(storedHash) > 10) {
          const hashed = await bcrypt.hash(password, 10);
          await User.updateOne({ _id: user._id }, { $set: { password: hashed } });
        }
      } catch {
        // keep existing hash
      }
    });

    res.cookie('token', token, cookieOptions());
    res.json({
      success: true,
      data: await authPayload(user, tenant),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.magicLogin = async (req, res) => {
  try {
    const token = String(req.body.token || req.query.token || '').trim();
    if (!token || token.length < 20) {
      return res.status(400).json({ success: false, message: 'Invite link is missing or invalid.' });
    }
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    const user = await User.findOne({
      inviteTokenHash: hash,
      inviteExpiresAt: { $gt: new Date() },
    }).select('+inviteTokenHash name email role permissions isActive tenantId mustChangePassword');
    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: 'Invite link expired or already used. Ask Nepatronix to send a new one.' });
    }
    if (user.role === 'platform_admin') {
      return res.status(403).json({ success: false, message: 'Invalid invite.' });
    }
    const tenant = await Tenant.findById(user.tenantId).lean();
    const blocked = shopLoginBlocked(tenant);
    if (blocked.blocked) {
      return res.status(403).json({ success: false, message: blocked.message });
    }
    const now = new Date();
    await User.updateOne(
      { _id: user._id },
      {
        $set: { failedLoginAttempts: 0, lastLogin: now },
        $unset: { inviteTokenHash: 1, inviteExpiresAt: 1, lockUntil: 1 },
      }
    );

    const jwtToken = generateToken(user);
    createAuditLog(user._id, 'login', 'user', user._id, { method: 'invite' }, null, req);
    res.cookie('token', jwtToken, cookieOptions());
    res.json({
      success: true,
      data: await authPayload(user, tenant),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.logout = async (req, res) => {
  res.cookie('token', '', { ...cookieOptions(), maxAge: 0 });
  res.cookie('impersonateTenantId', '', { ...cookieOptions(), maxAge: 0 });
  res.cookie('impersonateUntil', '', { ...cookieOptions(), maxAge: 0 });
  res.json({ success: true, message: 'Logged out successfully.' });
};

exports.getMe = async (req, res) => {
  const user = req.user.toObject ? req.user.toObject() : req.user;
  res.json({
    success: true,
    data: {
      ...(await authPayload(user, req.tenant)),
      impersonating: Boolean(req.impersonating),
      impersonatingUntil: req.impersonateUntil || null,
    },
  });
};

exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Current and new password are required.' });
    }
    if (String(newPassword).length < 8) {
      return res.status(400).json({ success: false, message: 'New password must be at least 8 characters.' });
    }
    if (isWeakPassword(newPassword)) {
      return res.status(400).json({ success: false, message: 'Choose a stronger password. Common passwords are not allowed.' });
    }
    if (currentPassword === newPassword) {
      return res.status(400).json({ success: false, message: 'New password must be different from the current password.' });
    }

    const account = await runWithTenant(null, () =>
      User.findById(req.user._id).select('+password mustChangePassword role tenantId name email permissions')
    );
    if (!account) return res.status(404).json({ success: false, message: 'User not found.' });

    const ok = await account.comparePassword(currentPassword);
    if (!ok) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
    }

    account.password = newPassword;
    account.mustChangePassword = false;
    await runWithTenant(null, () => account.save());

    await createAuditLog(account._id, 'update', 'user', account._id, null, { passwordChanged: true }, req);

    res.json({
      success: true,
      message: 'Password updated.',
      data: await authPayload(account, req.tenant),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getUsers = async (req, res) => {
  try {
    const users = await User.find().select('-password -loginHistory').sort({ createdAt: -1 }).lean();
    res.json({ success: true, data: users });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getRoles = async (req, res) => {
  try {
    const profile = industryProfile(req.tenant);
    const modules = profile?.modules || {};
    const roles = Object.entries(DEFAULT_ROLES)
      .filter(([key, config]) => {
        if (key === 'platform_admin') return false;
        if (config.module && !modules[config.module]) return false;
        return true;
      })
      .map(([key, config]) => ({
        key,
        name: config.name,
        description: config.description,
        landingPage: config.landingPage,
        permissions: config.permissions || [],
      }));

    const permissionGroups = PERMISSION_GROUPS
      .filter((group) => !group.module || modules[group.module])
      .map((group) => ({
        key: group.key,
        label: group.label,
        permissions: group.permissions.map((permKey) => ({
          key: permKey,
          label: PERMISSIONS[permKey] || permKey,
        })),
      }));

    res.json({ success: true, data: roles, permissionGroups, permissions: PERMISSIONS });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateUser = async (req, res) => {
  try {
    const { name, email, password, phone, role, salaryMonthly, permissions, isActive } = req.body;
    const actor = req.user;
    const user = await User.findById(req.params.id).select('+password');
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' });

    const actorRole = actor.role;
    const canManageAll = actorRole === 'super_admin';
    const canManageLogins = canManageAll || actorRole === 'admin';

    if (!canManageLogins) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    if (!canManageAll) {
      if (user.role === 'super_admin') {
        return res.status(403).json({ success: false, message: 'Admin cannot change the Super Admin account.' });
      }
      if (role && role === 'super_admin') {
        return res.status(403).json({ success: false, message: 'Cannot assign Super Admin role.' });
      }
    }

    if (user.role === 'super_admin' && ((role && role !== 'super_admin') || isActive === false)) {
      const remaining = await User.countDocuments({ role: 'super_admin', isActive: true, _id: { $ne: user._id } });
      if (remaining < 1) {
        return res.status(400).json({ success: false, message: 'Keep at least one active Super Admin.' });
      }
    }

    if (isActive === false && String(user._id) === String(actor._id)) {
      return res.status(400).json({ success: false, message: 'You cannot disable your own login.' });
    }

    if (email != null) {
      const nextEmail = String(email).toLowerCase().trim();
      if (!nextEmail) return res.status(400).json({ success: false, message: 'Email is required.' });
      const taken = await User.findOne({ email: nextEmail, _id: { $ne: user._id } });
      if (taken) return res.status(400).json({ success: false, message: 'That email is already in use.' });
      user.email = nextEmail;
    }
    if (name != null && String(name).trim()) user.name = String(name).trim();
    if (phone != null) user.phone = String(phone).trim();
    if (typeof isActive === 'boolean') user.isActive = isActive;
    if (salaryMonthly != null) {
      const salary = Number(salaryMonthly);
      if (!Number.isFinite(salary) || salary < 0) {
        return res.status(400).json({ success: false, message: 'Salary must be 0 or more.' });
      }
      user.salaryMonthly = salary;
    }
    if (role && DEFAULT_ROLES[role] && role !== 'platform_admin') {
      const roleChanged = user.role !== role;
      user.role = role;
      if (roleChanged && !Array.isArray(permissions)) {
        user.permissions = [];
      }
    }
    if (Array.isArray(permissions)) {
      const cleanPerms = sanitizePermissions(permissions);
      const defaultPerms = DEFAULT_ROLES[user.role]?.permissions || [];
      user.permissions = samePermissionSet(cleanPerms, defaultPerms) ? [] : cleanPerms;
    }
    if (password) {
      if (String(password).length < 6) {
        return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
      }
      user.password = password;
    }

    await user.save();
    await cacheDelPattern(`erp:auth:user:${user._id}`);
    await createAuditLog(
      actor._id,
      'update',
      'user',
      user._id,
      null,
      { email: user.email, role: user.role, isActive: user.isActive, passwordChanged: Boolean(password) },
      req
    );

    res.json({
      success: true,
      data: {
        _id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        permissions: user.permissions || [],
        salaryMonthly: user.salaryMonthly || 0,
        isActive: user.isActive,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
