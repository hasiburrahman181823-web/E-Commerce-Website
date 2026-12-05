export const departments = ["Men", "Women"];
export const categories = [
  { name: "Outerwear", image: 1, base: 6990, styles: ["Alpine Puffer", "Summit Parka", "Frostline Jacket", "Nord Wool Coat"] },
  { name: "Knitwear", image: 2, base: 3890, styles: ["Ridge Half-Zip", "Fjord Cable Knit", "Studio Crewneck", "Highland Turtleneck"] },
  { name: "Hoodies", image: 5, base: 3290, styles: ["Off-Duty Hoodie", "Summit Fleece", "Metro Zip Hoodie", "Heritage Pullover"] },
  { name: "Shirts", image: 6, base: 3090, styles: ["Workshop Overshirt", "Brushed Oxford", "North Flannel", "Field Corduroy Shirt"] },
  { name: "T-shirts", image: 7, base: 1590, styles: ["Essential Heavy Tee", "Studio Long Sleeve", "Everyday Crew Tee", "Relaxed Pocket Tee"] },
  { name: "Pants", image: 3, base: 3490, styles: ["Utility Cargo", "Studio Straight Leg", "Ridge Thermal Jogger", "Weekender Chino"] },
  { name: "Shoes", image: 4, base: 4990, styles: ["Altitude Runner", "Terrain Winter Boot", "Avenue Court Sneaker", "North Trail Shoe"] },
  { name: "Watches", image: 8, base: 6290, styles: ["Meridian Steel", "Horizon Field Watch", "Slate Chronograph", "Classic Dial Watch"] },
  { name: "Accessories", image: 12, base: 1290, styles: ["Highland Scarf", "Alpine Beanie", "Winter Layer Set", "City Knit Wrap"] },
];

export const colors = [
  ["Onyx", "#28303a"], ["Ivory", "#e8e1d4"], ["Slate", "#677383"], ["Ash", "#9d9692"],
  ["Forest", "#4b5949"], ["Sand", "#b6a187"], ["Oxblood", "#793843"], ["Ink", "#39475b"],
];

export const priceBands = [
  { id: "under-3000", label: "Under ৳3,000", min: 0, max: 2999 },
  { id: "3000-5999", label: "৳3,000–5,999", min: 3000, max: 5999 },
  { id: "6000-plus", label: "৳6,000 and up", min: 6000, max: Infinity },
];

export const sizeOptions = category => {
  if (category === "Shoes") return ["36", "37", "38", "39", "40", "41", "42", "43", "44", "45"];
  if (["Watches", "Accessories"].includes(category)) return ["One size"];
  return ["XS", "S", "M", "L", "XL", "XXL"];
};

const preferred = [0, 1, 2, 3, 4, 5, 6, 7];
export const demoCatalog = departments.flatMap((department, d) => categories.flatMap((category, c) =>
  category.styles.flatMap((name, style) => colors.map(([color, hex], shade) => {
    const id = `WT-${d + 1}${String(c + 1).padStart(2, "0")}${style + 1}${shade + 1}`;
    const price = category.base + 200 * style + 100 * (shade % 3);
    const image = 13 + c * 4 + style;
    const highlighted = style === 0 && shade === preferred[c % preferred.length] && d === c % 2;
    return {
      id, name, department, category: category.name, color, hex, price, image,
      group: `WT-P-${id.slice(4, -1)}`, categoryRank: c, styleRank: style,
      oldPrice: highlighted && c % 2 === 0 ? price + 1200 : null,
      stock: 8 + (d * 7 + c * 11 + style * 13 + shade * 3) % 42,
      featured: highlighted, winter: c !== 4 && c !== 7,
      description: `${name} in ${color}`,
      active: true, sample: true,
    };
  }))
));
const demos = new Map(demoCatalog.map(product => [product.id, product]));

export function demoProduct(id) {
  return demos.get(id);
}

export function rowProduct(row) {
  const original = demoProduct(row.id);
  const stored = JSON.parse(row.data);
  const upgradedImage = original && !stored.group && stored.image <= 12 ? { image: original.image } : {};
  return { ...original, ...stored, ...upgradedImage, id: row.id, stock: row.stock, active: Boolean(row.active) };
}

export function productGroup(product) {
  return product.group || product.id;
}

export function groupProducts(items) {
  const groups = new Map();
  for (const item of items) {
    const key = productGroup(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return Array.from(groups, ([group, variants]) => {
    const inStock = variants.filter(item => !item.sample && item.stock > 0);
    const visible = inStock.length ? inStock : variants;
    const representative = visible.find(item => item.featured) || visible[0];
    const fits = [...new Set(variants.map(item => item.department))];
    const swatchesByColor = new Map();
    for (const item of variants) {
      const listed = swatchesByColor.get(item.hex);
      if (!listed || (item.department === representative.department && listed.department !== representative.department)) {
        swatchesByColor.set(item.hex, item);
      }
    }
    const swatches = [...swatchesByColor.values()].map(({ id, color, hex }) => ({ id, color, hex }));
    return {
      ...representative, group, featured: variants.some(item => item.featured),
      startingPrice: Math.min(...visible.map(item => item.price)),
      maxPrice: Math.max(...visible.map(item => item.price)),
      stock: inStock.reduce((total, item) => total + item.stock, 0),
      swatches, fits, sample: variants.every(item => item.sample),
    };
  });
}
