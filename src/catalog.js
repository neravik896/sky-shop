// The import and the live bot share the same caption rules.
export const CHANNEL_ID = -1002287907361;
const alpha = ['4XS', '3XS', 'XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL'];
const categories = [
  [/шорт|джинсові|shorts/i, 'Шорти'],
  [/костюм|комплект|худи-штани|hoodie - pants|^nike tech fleece$/i, 'Костюми'],
  [/пуховик|жилетка|вітров|ветров|куртка|вітрів|jacket/i, 'Куртки'],
  [/худі|худи|зіп|hoodie|св[іе]тшот|светр|світшот|кофта|кардиган|полу замок/i, 'Худі'],
  [/джинс|штан|спортивки|jeans|pants/i, 'Штани'],
  [/футбол|поло|лонг|t-shirt|polo/i, 'Футболки'],
  [/кросів|крокси|капці|взуття|тапки|crocs|nike initiator|кеди|черевики|sneakers/i, 'Взуття'],
  [
    /шапк|окуляр|сумк|гаманець|рюкзак|нос(ки|ок)|шкарпет|рукавиц|кепка|годинник|браслет|ремін|балаклав|панам|шарф|пояс|аксесуар/i,
    'Аксесуари',
  ],
];
const strip = (s) =>
  s
    .replace(/[\uFE0F\u20E3]/g, '')
    .replace(/[–—]/g, '-')
    .replace(/\r/g, '')
    .trim();
export const sold = (t) =>
  /^(?:[❌🚫⛔\s]*)(?:продано|немає в наявності|sold out|#hide)(?:\s|$|[❌🚫])/iu.test(t.trim()) ||
  /(?:^|\s)#hide(?:\s|$)/i.test(t);
export const changedPrice = (text) => Number(strip(text).match(/нова ціна[\s:-]*(\d{2,7})/i)?.[1]) || 0;
function sizesFor(raw, name) {
  if (/універс|one size|регульов|регулюється|ширина|висота|\d\s*[хx×]\s*\d/i.test(raw)) return ['One Size'];
  if (/^\d+\s*-\s*\d+\s*\(/.test(raw)) return [raw.split('(')[0].trim()];
  if (/^довжина\s*-/i.test(raw)) return ['One Size'];
  const cm = /см/i.test(raw);
  if (cm && !/[SML]/i.test(raw)) return [...raw.matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0] + ' см');
  const s = raw
    .toUpperCase()
    .replace(/[Х]/g, 'X')
    .replace(/М/g, 'M')
    .replace(/С/g, 'S')
    .replace(/2XL/g, 'XXL')
    .replace(/2XS/g, 'XXS')
    .replace(/XXXL/g, '3XL')
    .split(/[(]|ДОВЖИНА/)[0]
    .trim();
  const range = s.match(/^([A-Z0-9]+)\s*-\s*([A-Z0-9]+)$/);
  if (range) {
    const [, a, b] = range;
    if (/^\d+$/.test(a) && /^\d+$/.test(b)) {
      if (/шкарпет|носки/i.test(name)) return [a + '–' + b];
      if (+b >= +a && b - a <= 30) return Array.from({ length: b - a + 1 }, (_, i) => String(+a + i));
    }
    if (alpha.includes(a) && alpha.indexOf(b) >= alpha.indexOf(a))
      return alpha.slice(alpha.indexOf(a), alpha.indexOf(b) + 1);
    return [];
  }
  const vals = s.split(/[.,\s/]+/).filter(Boolean);
  return vals.every((v) => alpha.includes(v) || /^\d{1,3}$/.test(v)) ? [...new Set(vals)] : [];
}
export function parsePost(caption, post, images) {
  const t = strip(caption)
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/(\d) (?=\d{3}(?!\d))/g, '$1');
  if (
    !images.length ||
    sold(t) ||
    /(?:^|\n)\s*(?:продано|немає в наявності|sold out)\s*[❌🚫]*\s*$/iu.test(t) ||
    !Number.isSafeInteger(post)
  )
    return [];
  const name = t
    .split('\n')[0]
    .replace(/^[^\p{L}\d]+|[^\p{L}\d)”"]+$/gu, '')
    .replace(/^Назва:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const category =
    categories.find(([re]) => re.test(name))?.[1] ||
    (/^(nike|adidas|jordan|asics|new balance)\s/i.test(name) ? 'Взуття' : null);
  if (!category || !name || name.length > 70) return [];
  const raw = t
    .match(/розмір[аиі]?\s*[:\-]?\s*([^\n]+)/i)?.[1]
    ?.replace(/[🧾✅🔥]/gu, '')
    .trim();
  const priceText = t.match(/(?:^|\n)[^\p{L}\d\n]*(?:нова )?ціна\s*[:\-]?\s*(?=\d)([^\n]+)/iu)?.[1];
  if (!raw || !priceText) return [];
  const priceLine = priceText.replace(/(\d) (?=\d{3}(?!\d))/g, '$1');
  let price = Number(priceLine.match(/^\d+/)?.[0]);
  const packs = [...t.matchAll(/(\d+) пар\s*-\s*(\d+)/gi)].filter(
    (m) => !t.slice(0, m.index).split('\n').at(-1).toLowerCase().includes('дроп'),
  );
  if (packs.length) price = Number(packs[0][2]);
  const newPrice = changedPrice(t) || Number(t.match(/ціна[: ]+\d+[₴ ]*[❌🚫]\s*(\d+)/iu)?.[1]);
  if (
    !price ||
    price > 10000000 ||
    /^\d+([.,]\d+|\s*[$€]|\s+\d+\b)/.test(priceLine) ||
    (/[❌🚫]/u.test(priceLine) && !newPrice)
  )
    return [];
  const sizeList = sizesFor(raw, name);
  if (!sizeList.length || sizeList.some((s) => s.length > 16)) return [];
  const details = [];
  if (/під замовлення/i.test(t)) details.push('Під замовлення.');
  if (/см|сяде на|регульов|регулюється/i.test(raw)) {
    let dims = raw;
    if (/висота|довжина/i.test(raw))
      dims += [...t.matchAll(/\n((?:ширина|обхват|глибина).+?см)/gi)].map((m) => ', ' + m[1]).join('');
    details.push('Розмір · ' + dims.replace(/,\s*$/, '') + '.');
  }
  const delivery = t.match(/(?:доставка|терміни)[: ]+(\d+\s*-\s*\d+\s*дн[а-яії]*)/i)?.[1];
  if (delivery) details.push('Термін у дописі · ' + delivery + '.');
  if (/\+\s*доставка/.test(t)) details.push('Доставка оплачується окремо.');
  details.push('Наявність і колір уточнюйте в менеджера перед оплатою.');
  const material = t.match(/(?:склад|матеріал)[: ]+([^\n📌]+)/iu)?.[1]?.trim();
  const p = {
    id: 'tg-' + post,
    post,
    name,
    category,
    image: images[0],
    images,
    price,
    sizes: sizeList,
    description: details.join(' '),
  };
  if (material) p.material = material;
  if (newPrice > 0 && newPrice <= 10000000) {
    if (newPrice < price) p.oldPrice = price;
    p.price = newPrice;
  }
  const max = priceLine.match(/^\d+\s*-\s*(\d+)/)?.[1];
  if (max && +max > price) {
    p.maxPrice = +max;
    p.inquiry = true;
  }
  if (packs.length)
    return packs
      .map(([, qty, unit]) => ({
        ...p,
        id: p.id + '-' + qty,
        name: name + ' · ' + qty + ' пар',
        price: +unit,
      }))
      .filter((v) => v.price > 0 && v.price <= 10000000);
  if (/пара\b|1 пара/i.test(priceText)) {
    p.name += ' · 1 пара';
    const box = t.match(/\n\s*(\d+) грн - 12 пар/i);
    if (box) return [p, { ...p, id: p.id + '-12', name: name + ' · 12 пар', price: +box[1] }];
  }
  return [p];
}
