"use client";

import type { ReactNode } from "react";
import {
  formatAdSlash,
  formatBsDash,
} from "@/lib/nepaliDate";
import {
  LedgerBook,
  StatementLine,
  moneyOnSide,
  nprAmount,
  nprCell,
  nprTotal,
  shortVoucherNo,
  withRunningBalance,
} from "@/lib/ledgerStatement";

type Props = {
  lines: StatementLine[];
  opening: number;
  closing: number;
  book: LedgerBook;
  emptyText?: string;
  companyName?: string;
  partyName?: string;
  accountGroup?: string;
  rowActions?: (line: StatementLine) => ReactNode;
  onVoucherClick?: (line: StatementLine) => void;
};

const cell = "border border-neutral-800 px-2 py-1.5 align-middle";

export default function AccountLedgerTable({
  lines,
  opening,
  closing,
  book,
  emptyText = "No ledger entries yet",
  companyName,
  partyName,
  accountGroup,
  rowActions,
  onVoucherClick,
}: Props) {
  const rows = withRunningBalance(lines, opening, book);
  const totalDebit = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const periodFrom = lines[0]?.date;
  const periodTo = lines[lines.length - 1]?.date;

  if (!lines.length) {
    return <p className="text-sm text-brand-400 text-center py-10">{emptyText}</p>;
  }

  return (
    <div>
      {(companyName || partyName) && (
        <div className="px-4 pt-4 pb-3">
          {companyName && <p className="text-[15px] font-bold uppercase tracking-wide text-black">{companyName}</p>}
          {partyName && <p className="text-[13px] font-bold uppercase text-black">{partyName} A/C</p>}
          {accountGroup && <p className="text-[12px] text-neutral-700">{accountGroup}</p>}
          {periodFrom && periodTo && (
            <>
              <p className="text-[12px] text-neutral-800 mt-1">
                {formatAdSlash(periodFrom)} to {formatAdSlash(periodTo)}
              </p>
              <p className="text-[12px] text-neutral-800">
                {formatBsDash(periodFrom)} to {formatBsDash(periodTo)}
              </p>
            </>
          )}
        </div>
      )}
      <div className="overflow-x-auto px-4 pb-4">
        <table className="w-full text-[13px] min-w-[960px] border-collapse border border-neutral-800">
          <thead>
            <tr className="bg-neutral-100">
              <th className={`${cell} text-center text-[11px] font-bold uppercase tracking-wide`}>Date</th>
              <th className={`${cell} text-center text-[11px] font-bold uppercase tracking-wide`}>Date</th>
              <th className={`${cell} text-left text-[11px] font-bold uppercase tracking-wide`}>Particulars</th>
              <th className={`${cell} text-center text-[11px] font-bold uppercase tracking-wide`}>Vch No</th>
              <th className={`${cell} text-center text-[11px] font-bold uppercase tracking-wide`}>Ref No</th>
              <th className={`${cell} text-center text-[11px] font-bold uppercase tracking-wide`}>Vch Type</th>
              <th className={`${cell} text-right text-[11px] font-bold uppercase tracking-wide`}>Debit</th>
              <th className={`${cell} text-right text-[11px] font-bold uppercase tracking-wide`}>Credit</th>
              <th className={`${cell} text-right text-[11px] font-bold uppercase tracking-wide`}>Running Balance</th>
              {rowActions ? <th className={cell} /> : null}
            </tr>
          </thead>
          <tbody>
            <tr className="font-semibold">
              <td className={cell} />
              <td className={cell} />
              <td className={cell} />
              <td className={cell} />
              <td className={cell} />
              <td className={`${cell} text-right`}>Opening Balance:</td>
              <td className={`${cell} text-right tabular-nums`}>{moneyOnSide(opening, book, "debit")}</td>
              <td className={`${cell} text-right tabular-nums`}>{moneyOnSide(opening, book, "credit")}</td>
              <td className={`${cell} text-right tabular-nums`}>{nprAmount(Math.abs(opening))}</td>
              {rowActions ? <td className={cell} /> : null}
            </tr>
            {rows.map((line) => (
              <tr key={line.key || `${line.voucherNo}-${line.date}`}>
                <td className={`${cell} text-center whitespace-nowrap`}>{formatAdSlash(line.date)}</td>
                <td className={`${cell} text-center whitespace-nowrap`}>{formatBsDash(line.date)}</td>
                <td className={cell}>
                  <div>{line.particulars}</div>
                  {line.items && line.items.length > 0 && (
                    <ul className="mt-1 space-y-0.5 text-[11px] text-neutral-600 pl-2">
                      {line.items.map((item, idx) => (
                        <li key={idx}>
                          • {item.productName} × {item.quantity} @ {nprAmount(item.unitPrice)} = <span className="font-medium text-neutral-800">{nprAmount(item.subtotal)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {line.billAllocations && line.billAllocations.length > 0 && (
                    <p className="mt-1 text-[11px] text-neutral-600 pl-2">
                      Against: {line.billAllocations.map((a) => `${shortVoucherNo(a.invoiceNumber)} (${nprAmount(a.amount)})`).join(", ")}
                    </p>
                  )}
                </td>
                <td className={`${cell} text-center whitespace-nowrap`}>
                  {onVoucherClick && line.voucherNo && line.vchType !== "Receipt" && line.vchType !== "Refund" ? (
                    <button
                      type="button"
                      onClick={() => onVoucherClick(line)}
                      title="Click to view bill products"
                      className="text-brand-800 hover:text-brand-950 hover:underline font-medium cursor-pointer"
                    >
                      {shortVoucherNo(line.voucherNo)}
                    </button>
                  ) : (
                    shortVoucherNo(line.voucherNo)
                  )}
                </td>
                <td className={`${cell} text-center whitespace-nowrap`}>{line.refNo || ""}</td>
                <td className={`${cell} text-center`}>{line.vchType}</td>
                <td className={`${cell} text-right tabular-nums`}>{nprCell(line.debit)}</td>
                <td className={`${cell} text-right tabular-nums`}>{nprCell(line.credit)}</td>
                <td className={`${cell} text-right tabular-nums`}>{nprAmount(Math.abs(line.running))}</td>
                {rowActions ? <td className={`${cell} text-right whitespace-nowrap`}>{rowActions(line)}</td> : null}
              </tr>
            ))}
            <tr className="font-semibold">
              <td className={cell} colSpan={5} />
              <td className={`${cell} text-right`}>Current Total</td>
              <td className={`${cell} text-right tabular-nums`}>{nprTotal(totalDebit)}</td>
              <td className={`${cell} text-right tabular-nums`}>{nprTotal(totalCredit)}</td>
              <td className={cell} />
              {rowActions ? <td className={cell} /> : null}
            </tr>
            <tr className="font-semibold">
              <td className={cell} colSpan={5} />
              <td className={`${cell} text-right`}>Closing Balance:</td>
              <td className={`${cell} text-right tabular-nums`}>{moneyOnSide(closing, book, "debit")}</td>
              <td className={`${cell} text-right tabular-nums`}>{moneyOnSide(closing, book, "credit")}</td>
              <td className={`${cell} text-right tabular-nums`}>{nprTotal(Math.abs(closing))}</td>
              {rowActions ? <td className={cell} /> : null}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
