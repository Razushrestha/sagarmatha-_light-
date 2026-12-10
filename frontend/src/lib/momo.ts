export const MOMO_FILLINGS = ["Veg", "Chicken", "Buff", "Pork"] as const;

type StationItem = {
  station?: string;
  attrs?: { station?: string; role?: string };
  role?: string;
  categoryName?: string;
  category?: string;
  productName?: string;
  name?: string;
  quantity?: number;
  recipeDeducted?: Array<{ role?: string; productName?: string; qty?: number }>;
};

export function kitchenStation(item: StationItem = {}) {
  const explicit = String(item.station || item.attrs?.station || "").toLowerCase();
  if (explicit === "drinks" || explicit === "bar") return "drinks";
  if (explicit === "kitchen") return "kitchen";
  const role = String(item.attrs?.role || item.role || "").toLowerCase();
  if (role === "drink" || role === "beverage") return "drinks";
  const category = String(item.categoryName || item.category || "").toLowerCase();
  if (category.includes("drink") || category.includes("beverage")) return "drinks";
  const name = String(item.productName || item.name || "");
  if (/\b(coke|coca[- ]?cola|sprite|fanta|dew|pepsi|juice|lassi|soda|water)\b/i.test(name)) return "drinks";
  return "kitchen";
}

export function splitKitchenStations<T extends StationItem>(items: T[] = []) {
  const kitchen: T[] = [];
  const drinks: T[] = [];
  for (const item of items) {
    if (kitchenStation(item) === "drinks") {
      drinks.push(item);
      continue;
    }
    kitchen.push(item);
    const qty = Number(item.quantity) || 1;
    for (const line of item.recipeDeducted || []) {
      if (String(line.role || "").toLowerCase() !== "drink") continue;
      drinks.push({
        ...item,
        productName: line.productName || "Drink",
        quantity: qty * (Number(line.qty) || 1),
        station: "drinks",
        modifiers: undefined,
      });
    }
  }
  return { kitchen, drinks };
}
