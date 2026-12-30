const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const paths = {
  shorts: 'M5 4h14l2 15h-7l-2-7-2 7H3zM5 7h14m-9 0-5 5m9-5 5 5',
  suit: 'M7 2 2 5l2 4 2-1v5h12V8l2 1 2-4-5-3a6 6 0 0 1-10 0ZM6 16h12l1 6h-5l-2-3-2 3H5z',

  menu: 'M3 6h18M3 12h18M3 18h18',
  search: 'M20.5 20.5 16 16M18 10.5A7.5 7.5 0 1 1 3 10.5a7.5 7.5 0 1 1 15 0',
  heart: 'M12 21C9 18.3 2 14.1 2 8.6A5.4 5.4 0 0 1 12 5.8 5.4 5.4 0 0 1 22 8.6C22 14.1 15 18.3 12 21Z',
  bag: 'M4 7.5h16l1.2 12A2 2 0 0 1 19 22H5a2 2 0 0 1-2.2-2.5ZM8 10V6a4 4 0 0 1 8 0v4',
  down: 'm6 9 6 6 6-6',
  left: 'm15 5-7 7 7 7',
  right: 'm9 5 7 7-7 7',
  arrow: 'M3 12h17m-7-7 7 7-7 7',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  x: 'm6 6 12 12M18 6 6 18',
  check: 'm4 13 5 5L20 6',
  sliders:
    'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  sort: 'M7 3v17m-4-4 4 4 4-4M17 21V4m-4 4 4-4 4 4',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  hoodie:
    'M8 7a4.5 5 0 1 1 8 0l4 2 2 10-3 1-2-7v8H7v-8l-2 7-3-1L4 9l4-2 4 2 4-2M10 10v3m4-3v3m-5 5 1-2h4l1 2',
  shirt: 'M8 3 2 6l2 5 3-1v11h10V10l3 1 2-5-6-3a4 4 0 0 1-8 0Z',
  jacket: 'M8 6V3h8v3l4 2 2 11-3 1-2-8v9H7v-9l-2 8-3-1L4 8zM8 6l4 2 4-2m-4 2v13m-3-5-2 2m8-2 2 2',
  pants: 'M7 2h10l2 20h-5l-2-13-2 13H5zM7 5h10m-7 0L7 9m7-4 3 4',
  shoe: 'M2 12V8c0-1 1-1 2 0 2 2 5 1 6-1l1-2 5 6 5 2q1 1 1 3v2H2zm0 3h20m-8-6-2 2m4 0-2 2',
  cap: 'M2 15v-3a8 8 0 0 1 16 0v2l4 3c0 2-4 2-7 1zM2 15l16-1M9 14q0-8 4-9',
  copy: 'M8 8h12v13H8zM5 16H3V3h12v2',
  trash: 'M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6m5 4v7m4-7v7',
  telegram: 'M2 11 22 3l-4 18-7-5-4 3v-5zm5 3 10-7-6 9',
};
const icon = (name) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name] || paths.grid}"/></svg>`;
$$('[data-icon]').forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
$('#year').textContent = new Date().getFullYear();
const categoryIcons = {
  'Усі товари': 'grid',
  Худі: 'hoodie',
  Футболки: 'shirt',
  Куртки: 'jacket',
  Штани: 'pants',
  Шорти: 'shorts',
  Костюми: 'suit',
  Взуття: 'shoe',
  Аксесуари: 'cap',
};
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const money = (n) => new Intl.NumberFormat('uk-UA').format(n) + ' ₴';
const read = (key) => {
  try {
    const a = JSON.parse(localStorage.getItem('sky:' + key));
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
};
const save = (key, value) => {
  try {
    localStorage.setItem('sky:' + key, JSON.stringify(value));
  } catch {}
};
const modal = $('#modal'),
  panel = $('#panel'),
  search = $('#search');
let shop,
  products = [],
  categories = [],
  cart = [],
  favorites = new Set(),
  slide = 0;
let category = 'Усі товари',
  filters = {},
  favoriteView = false,
  draft = {},
  selectedSize,
  current;
let sending = false,
  toastTimer,
  lastAttempt;
const product = (id) => products.find((p) => p.id === id);
const total = () => cart.reduce((sum, line) => sum + product(line.id).price * line.qty, 0);
function toast(text) {
  const el = modal.open ? $('#notice') : $('#toasts');
  $('#toasts').hidden = true;
  el.innerText = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 2500);
}
function updateCounters() {
  $('#cartCount').innerText = cart.reduce((n, line) => n + line.qty, 0);
  $('#favDot').hidden = !favorites.size;
  $('#favoritesBtn').setAttribute('aria-pressed', favoriteView);
  save('cart', cart);
  save('favorites', [...favorites]);
}
function openPanel(title, body, kind = 'drawer', back = '') {
  modal.className = kind;
  panel.innerHTML = `<div class="panelHead">${back ? `<button class="iconBtn" data-act="${back}" aria-label="Повернутися">${icon('left')}</button>` : ''}
    <h2 id="dialogTitle">${title}</h2><button class="iconBtn close" data-act="close" aria-label="Закрити">${icon('x')}</button></div>
    ${body}<div id="notice" role="status" hidden></div>`;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  panel.querySelector('.close').focus({ preventScroll: true });
}
function close() {
  if (!sending && modal.open) modal.close();
}
modal.addEventListener('cancel', (e) => {
  if (sending) e.preventDefault();
});
modal.addEventListener('click', (e) => {
  if (e.target === modal) close();
});
modal.addEventListener('close', () => {
  panel.replaceChildren();
});
function hideMenu() {
  $('#catalogMenu').hidden = true;
  $('#catalogBtn').setAttribute('aria-expanded', 'false');
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    hideMenu();
    $('.header').classList.remove('searchOpen');
  }
});
const slides = [
  ['hero', 'Нова колекція', 'SKY SHOP', 'До каталогу', 'all', 'Куртки та шапка з нової колекції SKY SHOP'],
  ['drop', 'Взуття та новинки', 'NEW DROP', 'Дивитися новинки', 'new', 'Чорні кросівки та синя сумка SKY SHOP'],
  ['sale', 'Вибрані моделі', 'SALE', 'До знижок', 'sale', 'Шкіряна сумка та годинник SKY SHOP'],
];
function changeSlide(n) {
  slide = (n + slides.length) % slides.length;
  const [image, label, title, button, , alt] = slides[slide];
  $('.bannerPic').src = '/img/' + image + '.jpg';
  $('.bannerPic').alt = alt;
  $('.banner').dataset.slide = slide;
  $('.kicker span').textContent = label;
  $('h1').textContent = title;
  $('.heroButton span').textContent = button;
  $$('.dots button').forEach((el, i) => el.setAttribute('aria-pressed', i === slide));
}
let touch;
$('.banner').addEventListener(
  'touchstart',
  (e) => {
    touch = e.touches[0];
  },
  { passive: true },
);
$('.banner').addEventListener('touchend', (e) => {
  if (!touch) return;
  const dx = e.changedTouches[0].clientX - touch.clientX;
  if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(e.changedTouches[0].clientY - touch.clientY))
    changeSlide(slide + (dx < 0 ? 1 : -1));
  touch = null;
});
function categoryButtons(icons = true) {
  return categories
    .map(
      (c) =>
        `<button data-act="category" data-id="${esc(c)}" aria-pressed="${c === category}">${icons ? icon(categoryIcons[c]) : ''}${esc(c)}</button>`,
    )
    .join('');
}
function price(p) {
  return `<span class="price">${money(p.price)}${p.maxPrice ? ' – ' + money(p.maxPrice) : ''}${p.oldPrice ? `<del>${money(p.oldPrice)}</del>` : ''}</span>`;
}
function heart(p) {
  const fav = favorites.has(p.id);
  return `<button class="heart iconBtn" aria-pressed="${fav}" data-act="heart" data-id="${p.id}" aria-label="${fav ? 'Видалити з обраного' : 'Додати в обране'} · ${esc(p.name)}">${icon('heart')}</button>`;
}
function card(p) {
  const tag = p.oldPrice
    ? `<b class="tag sale">−${Math.round((1 - p.price / p.oldPrice) * 100)}%</b>`
    : p.new
      ? '<b class="tag">NEW</b>'
      : '';
  return `<article class="product">
    <button class="photo" data-act="item" data-id="${p.id}"><img loading="lazy" decoding="async" src="${p.image}" alt="${esc(p.name)}">${tag}</button>
    ${heart(p)}
    <div class="cardInfo"><div><button data-act="item" data-id="${p.id}" class="cardName">${esc(p.name)}</button>${price(p)}</div>
    <button class="quick" data-act="item" data-id="${p.id}" aria-label="Обрати розмір · ${esc(p.name)}">${icon('plus')}</button></div></article>`;
}
function empty(symbol, title, description) {
  return `<div class="empty">${icon(symbol)}<h3>${title}</h3><p>${description}</p>
    <button class="primary" data-act="collection" data-id="all">До каталогу ${icon('arrow')}</button></div>`;
}
let visibleCount = 24,
  lastQuery = '';
function render() {
  const q = search.value.toLocaleLowerCase('uk').trim();
  const f = filters;
  const results = products.filter(
    (p) =>
      (category === categories[0] || category === p.category) &&
      (!favoriteView || favorites.has(p.id)) &&
      (!f.new || p.new) &&
      (!f.sale || p.oldPrice) &&
      (!f.min || p.price >= +f.min) &&
      (!f.max || p.price <= +f.max) &&
      (!f.sizes?.length || f.sizes.some((size) => p.sizes.includes(size))) &&
      (!q ||
        q
          .split(/\s+/)
          .every((w) => [p.name, p.color, p.category].join(' ').toLocaleLowerCase('uk').includes(w))),
  );
  const sort = $('#sort');
  if (sort.value === 'asc') results.sort((a, b) => a.price - b.price);
  if (sort.value === 'desc') results.sort((a, b) => b.price - a.price);
  if (sort.value === 'new') results.sort((a, b) => Number(!!b.new) - Number(!!a.new));
  $('#sortTitle').textContent = sort.value ? sort.selectedOptions[0].textContent : 'Сортування';
  $('#searchClear').hidden = !q;
  const active = [f.new, f.sale, f.min || f.max, f.sizes?.length].filter(Boolean).length;
  $('#filterCount').hidden = !active;
  $('#filterCount').textContent = active;
  $$('#categories button,#catalogMenu button').forEach((b) =>
    b.setAttribute('aria-pressed', b.dataset.id === category),
  );
  const nextQuery = JSON.stringify([q, category, favoriteView, filters, sort.value]);
  if (lastQuery !== nextQuery) visibleCount = 24;
  lastQuery = nextQuery;
  const selection = $('#selection');
  selection.hidden = !(favoriteView || q || active);
  const tags = [
    favoriteView ? 'Обране' : '',
    q ? 'Пошук «' + esc(search.value.trim()) + '»' : '',
    f.new ? 'Новинки' : '',
    f.sale ? 'Знижки' : '',
    f.min ? 'від ' + money(f.min) : '',
    f.max ? 'до ' + money(f.max) : '',
    f.sizes?.map(esc).join(', '),
  ].filter(Boolean);
  selection.innerHTML = `<span>${tags.join(' · ')} (${results.length})</span><button data-act="reset">Скинути ${icon('x')}</button>`;
  $('#products').innerHTML = results.length
    ? results.slice(0, visibleCount).map(card).join('') +
      (results.length > visibleCount
        ? `<div class="more"><button data-act="more" class="secondary">Показати ще ${icon('down')}</button><small>${visibleCount} з ${results.length}</small></div>`
        : '')
    : favoriteView && !favorites.size
      ? empty('heart', 'В обраному порожньо', 'Натисніть на сердечко біля товару, щоб зберегти його тут.')
      : empty('search', 'Нічого не знайдено', 'Змініть запит або скиньте фільтри.');
  updateCounters();
}
function scrollCatalog() {
  $('#catalog').scrollIntoView({
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  });
}
function reset() {
  category = categories[0];
  favoriteView = false;
  filters = {};
  search.value = '';
  $('#sort').value = '';
  $('#categories').scrollLeft = 0;
}
function collection(id) {
  close();
  reset();
  if (id === 'new' || id === 'sale') filters[id] = true;
  if (categories.includes(id)) category = id;
  if (id === 'favorites') favoriteView = true;
  render();
  scrollCatalog();
}
$('#searchForm').onsubmit = (e) => {
  e.preventDefault();
  if (!shop) return;
  search.blur();
  render();
  scrollCatalog();
};
search.oninput = () => {
  if (shop) render();
};
$('#sort').onchange = render;
function filterPanel() {
  const sizes = [...new Set(products.flatMap((p) => p.sizes))];
  openPanel(
    'Фільтри',
    `<form id="filterForm" class="fields">
    <fieldset><legend>Ціна, ₴</legend><div class="pair">
      <label>Від<input type="number" min="0" name="min" placeholder="0" value="${filters.min || ''}"></label>
      <label>До<input type="number" min="0" name="max" placeholder="${Math.max(...products.map((p) => p.price))}" value="${filters.max || ''}"></label>
    </div></fieldset>
    <fieldset><legend>Розмір</legend><div class="sizes">${sizes.map((size) => `<label><input type="checkbox" name="sizes" value="${esc(size)}" ${filters.sizes?.includes(size) ? 'checked' : ''}><span>${esc(size)}</span></label>`).join('')}</div></fieldset>
    <fieldset><legend>Колекція</legend>
      <label class="tick"><input name="new" type="checkbox" ${filters.new ? 'checked' : ''}>Новинки</label>
      <label class="tick"><input name="sale" type="checkbox" ${filters.sale ? 'checked' : ''}>Знижки</label>
    </fieldset>
    <div class="pair"><button type="button" class="secondary" data-act="clearFilters">Скинути</button><button class="primary">Застосувати</button></div>
  </form>`,
  );
  $('#filterForm').onsubmit = (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    if (form.get('max') && +form.get('min') > +form.get('max')) return toast('Перевірте межі ціни.');
    filters = { ...Object.fromEntries(form), sizes: form.getAll('sizes') };
    render();
    close();
    scrollCatalog();
  };
}

let photoIndex = 0;
function gallery(index) {
  const images = current.images || [current.image];
  photoIndex = (index + images.length) % images.length;
  $('#mainPhoto').src = images[photoIndex];
  $('#counter').textContent = photoIndex + 1 + ' / ' + images.length;
  const thumbs = $$('.thumbs button');
  thumbs.forEach((b, i) => b.setAttribute('aria-pressed', i === photoIndex));
  if (thumbs[photoIndex]) $('.thumbs').scrollLeft = thumbs[photoIndex].offsetLeft - 80;
}
document.addEventListener('keydown', (e) => {
  if (!modal.open || !$('#counter') || e.target.matches('input')) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') gallery(photoIndex + (e.key === 'ArrowLeft' ? -1 : 1));
});
function showProduct(id) {
  photoIndex = 0;
  const p = (current = product(id));
  selectedSize = p.sizes.length === 1 ? p.sizes[0] : '';
  openPanel(
    'Про товар',
    `<div class="detail">
    <div class="gallery"><div class="photo"><img id="mainPhoto" src="${p.image}" alt="${esc(p.name)}">${heart(p)}
      ${p.images?.length > 1 ? `<button class="galleryPrev" data-act="gprev" aria-label="Попереднє фото">${icon('left')}</button><button class="galleryNext" data-act="gnext" aria-label="Наступне фото">${icon('right')}</button><span id="counter">1 / ${p.images.length}</span>` : ''}
      </div>${p.images?.length > 1 ? `<div class="thumbs">${p.images.map((src, i) => `<button data-act="thumb" data-id="${i}" aria-pressed="${!i}" aria-label="Фото ${i + 1}"><img src="${src}" alt=""></button>`).join('')}</div>` : ''}</div>
    <div class="detailInfo"><small>${esc(p.category)}${p.color ? ' · ' + esc(p.color) : ''}${p.post ? ' · № ' + p.post : ''}</small>
      <h3>${esc(p.name)}</h3>${price(p)}
      <fieldset><legend>Розмір</legend><div class="sizes">
        ${p.sizes.map((s) => `<button data-act="size" data-id="${esc(s)}" aria-pressed="${selectedSize === s}">${esc(s)}</button>`).join('')}
      </div><p id="sizeError" role="alert" hidden>Спочатку оберіть розмір.</p></fieldset>
      ${p.inquiry ? `<a class="primary wide" href="https://t.me/${shop.manager}" target="_blank" rel="noopener">Уточнити ціну моделі ↗</a>` : `<label class="shade">Колір або варіант (необов’язково)<input maxlength="25" id="shade" placeholder="Наприклад, чорний"></label><button class="primary wide" data-act="add">${icon('bag')} Додати в кошик</button>`}
      <p>${esc(p.description)}</p>${p.material ? `<p><b>Склад</b> · ${esc(p.material)}</p>` : ''}
      ${p.post ? `<a class="textLink" href="https://t.me/${shop.channel}/${p.post}" target="_blank" rel="noopener">Допис у Telegram ↗</a><br>` : ''}
      <a class="textLink" href="https://t.me/${shop.manager}" target="_blank" rel="noopener">Запитати про розмір ↗</a>
    </div></div>`,
    'detailModal',
  );
  const stage = $('.gallery .photo');
  let start;
  stage.ontouchstart = (e) => {
    start = e.touches[0];
  };
  stage.ontouchend = (e) => {
    if (!start || !$('#counter')) return;
    const dx = e.changedTouches[0].clientX - start.clientX;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.changedTouches[0].clientY - start.clientY))
      gallery(photoIndex + (dx < 0 ? 1 : -1));
  };
}
function add() {
  if (!selectedSize) {
    $('#sizeError').hidden = false;
    return;
  }
  const shade = $('#shade').value.trim();
  const line = cart.find(
    (item) => item.id === current.id && item.size === selectedSize && (item.shade || '') === shade,
  );
  if (line?.qty >= 10) return toast('У кошику вже 10 одиниць цього розміру.');
  if (line) line.qty++;
  else {
    if (cart.length >= 20) return toast('Максимум 20 позицій в одному замовленні.');
    cart.push({ id: current.id, qty: 1, size: selectedSize, shade });
  }
  updateCounters();
  showCart();
}
function changeQty(index, delta) {
  const line = cart[index];
  if (delta === 0) cart.splice(index, 1);
  else line.qty = Math.min(10, Math.max(1, line.qty + delta));
  updateCounters();
  const y = modal.scrollTop;
  showCart();
  modal.scrollTop = y;
}
function showCart() {
  if (!cart.length)
    return openPanel(
      'Кошик',
      empty('bag', 'Кошик порожній', 'Додайте товар з каталогу, щоб оформити замовлення.'),
    );
  openPanel(
    'Кошик',
    `<div class="cartList">${cart
      .map(({ id, size, qty, shade }, i) => {
        const p = product(id);
        return `<div class="line">
      <img src="${p.image}" alt="">
      <div><h3>${esc(p.name)}</h3><small>Розмір · ${esc(size)}${shade ? ' · ' + esc(shade) : ''}</small>
      <div class="quantity"><button data-act="minus" data-id="${i}" aria-label="Зменшити" ${qty === 1 ? 'disabled' : ''}>${icon('minus')}</button>${qty}
      <button data-act="plus" data-id="${i}" aria-label="Збільшити" ${qty === 10 ? 'disabled' : ''}>${icon('plus')}</button></div></div>
      <div><button class="iconBtn" data-act="remove" data-id="${i}" aria-label="Видалити ${esc(p.name)}">${icon('trash')}</button>
      <b>${money(qty * p.price)}</b></div>
    </div>`;
      })
      .join('')}</div>
    <div class="cartFoot"><div class="sum">Разом <b>${money(total())}</b></div>
    <button class="primary wide" data-act="checkout">Перейти до оформлення ${icon('arrow')}</button>
    <button class="secondary wide" data-act="close">Продовжити покупки</button></div>`,
  );
}
function paymentDetails(method, amount, prepay) {
  return `<div class="paybox">
    <div>Передоплата <strong>${money(prepay)}</strong></div>
    ${method === 'cod' ? `<div>При отриманні <strong>${money(amount - prepay)}</strong></div>` : ''}
    <button type="button" data-act="copy" title="Скопіювати номер картки" aria-label="Скопіювати номер картки">
      <span>${shop.card.match(/.{4}/g).join(' ')}</span>${icon('copy')}</button>
    <p>Дочекайтеся підтвердження наявності від менеджера перед переказом.</p>
  </div>`;
}
async function copyNumber(button) {
  try {
    await navigator.clipboard.writeText(shop.card);
  } catch {
    const temp = document.createElement('textarea');
    temp.value = shop.card;
    temp.className = 'clipboard';
    panel.append(temp);
    temp.select();
    const ok = document.execCommand('copy');
    temp.remove();
    if (!ok) return toast('Виділіть номер та скопіюйте його вручну.');
  }
  button.querySelector('svg').outerHTML = icon('check');
  toast('Номер картки скопійовано');
}
function checkout() {
  const input = (name, label, placeholder, max, extra = '') => `<label>${label}
    <input name="${name}" required placeholder="${placeholder}" maxlength="${max}" value="${esc(draft[name] || '')}" ${extra}></label>`;
  openPanel(
    'Оформлення замовлення',
    `<form id="checkout" class="fields">
    <fieldset><legend>Отримувач</legend>
      ${input('name', 'Прізвище, ім’я та по батькові', 'Коваленко Олена Іванівна', 95, 'autocomplete="name"')}
      <div class="pair">
        ${input('phone', 'Телефон', '+380 00 000 00 00', 30, 'type="tel" autocomplete="tel"')}
        ${input('telegram', 'Telegram', '@username', 33, 'autocomplete="off" autocapitalize="off" spellcheck="false"')}
      </div>
    </fieldset>
    <fieldset><legend>Доставка Новою поштою</legend>
      <div class="pair">
        ${input('city', 'Місто', 'Київ', 75, 'autocomplete="address-level2"')}
        ${input('branch', 'Відділення', '№ 12', 100)}
      </div>
    </fieldset>
    <fieldset><legend>Спосіб оплати</legend>
      <label class="tick"><input type="radio" name="payment" value="card" ${draft.payment !== 'cod' ? 'checked' : ''}>Повна передоплата на картку</label>
      <label class="tick"><input type="radio" name="payment" value="cod" ${draft.payment === 'cod' ? 'checked' : ''}>Післяплата з авансом ${money(Math.min(total(), shop.deposit))}</label>
      <div id="payment"></div>
    </fieldset>
    <div class="summary">${cart.map((item) => `<div><span>${esc(product(item.id).name)} · ${esc(item.size)}${item.shade ? ' · ' + esc(item.shade) : ''} × ${item.qty}</span><b>${money(product(item.id).price * item.qty)}</b></div>`).join('')}</div>
    <div class="sum">Разом <b>${money(total())}</b></div>
    <small>Вартість доставки та комісія за післяплату визначаються за тарифами Нової пошти. Дані замовлення отримає менеджер у Telegram.</small>
    <p id="formError" role="alert" hidden></p>
    <button class="primary wide" type="submit">Оформити замовлення ${icon('arrow')}</button>
  </form>`,
    'drawer checkout',
    'cart',
  );
  const form = $('#checkout');
  const update = () => {
    $('#payment').innerHTML = paymentDetails(
      form.elements.payment.value,
      total(),
      form.elements.payment.value === 'cod' ? Math.min(shop.deposit, total()) : total(),
    );
  };
  update();
  form.oninput = (e) => {
    draft = Object.fromEntries(new FormData(form));
    if (e.target.name === 'payment') update();
  };
  form.onsubmit = submit;
}
function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
  return hex.replace(/(.{8})(.{4})(.{4})(.{4})(.*)/, '$1-$2-$3-$4-$5');
}
async function submit(e) {
  e.preventDefault();
  if (sending || !cart.length) return;
  const form = e.target,
    btn = form.querySelector('[type=submit]'),
    error = $('#formError');
  draft = Object.fromEntries(new FormData(form));
  const input = { ...draft, items: cart, expectedTotal: total() };
  const fingerprint = JSON.stringify(input);
  if (lastAttempt?.fingerprint !== fingerprint) lastAttempt = { fingerprint, requestId: newId() };
  sending = true;
  error.hidden = true;
  btn.innerText = 'Надсилаємо…';
  $$('dialog input,dialog button').forEach((el) => (el.disabled = true));
  try {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...input, requestId: lastAttempt.requestId }),
      signal: AbortSignal.timeout(15000),
    });
    const result = await res.json();
    if (!res.ok) {
      error.textContent = result.error;
      error.hidden = false;
      return;
    }
    cart = [];
    draft = {};
    lastAttempt = null;
    updateCounters();
    openPanel(
      'Замовлення прийнято',
      `<div class="info success">
      <div class="successIcon">${icon('check')}</div>
      <h3>Дякуємо за замовлення!</h3><b>№ ${esc(result.id)}</b>
      <p>${result.delivered ? 'Менеджер отримав замовлення.' : 'Замовлення збережено. Очікуємо на передачу менеджеру.'} Для уточнення деталей напишіть нам у Telegram.</p>
      ${paymentDetails(input.payment, result.total, result.prepay)}
      <a class="primary wide" href="https://t.me/${shop.manager}" target="_blank" rel="noopener">${icon('telegram')} Написати менеджеру</a>
      <button class="secondary wide" data-act="close">Продовжити покупки</button></div>`,
    );
  } catch {
    error.textContent =
      'Не вдалося отримати підтвердження. Перевірте зв’язок і повторіть спробу з тими ж даними.';
    error.hidden = false;
  } finally {
    sending = false;
    $$('dialog input,dialog button').forEach((el) => (el.disabled = false));
    btn.innerText = 'Оформити замовлення';
  }
}
function contacts() {
  const link = (title, username) =>
    `<a class="contact" href="https://t.me/${username}" target="_blank" rel="noopener">${icon('telegram')}<span>${title}<small>@${username}</small></span>↗</a>`;
  openPanel(
    'Контакти',
    `<div class="info"><p>Допоможемо обрати розмір і перевіримо наявність товару.</p>
    ${link('Менеджер', shop.manager)}${link('Telegram-канал', shop.channel)}${link('Бот замовлень', shop.bot)}</div>`,
  );
}
function delivery() {
  openPanel(
    'Доставка та оплата',
    `<div class="info">
    <h3>Нова пошта</h3><p>Відправляємо по Україні у вибране відділення Нової пошти. Термін відправлення узгоджує менеджер під час підтвердження замовлення. Доставка оплачується окремо за тарифами перевізника.</p>
    <h3>Повна передоплата</h3><p>Після підтвердження замовлення переказуйте вартість товарів на картку, зазначену під час оформлення.</p>
    <h3>Післяплата</h3><p>Передоплата становить ${money(shop.deposit)} та зараховується до вартості товарів. Залишок і комісію за переказ сплачуєте у відділенні.</p>
    <a class="secondary wide" href="https://t.me/${shop.manager}" target="_blank" rel="noopener">Запитати менеджера ↗</a></div>`,
  );
}
function privacy() {
  openPanel(
    'Конфіденційність',
    `<div class="info"><h3>Дані для доставки</h3>
    <p>Ім’я, номер телефону, Telegram, місто, відділення та склад замовлення зберігаються на сервері магазину й передаються менеджеру через Telegram для підтвердження покупки та організації доставки Новою поштою.</p>
    <h3>Кошик і обране</h3><p>Ці списки зберігаються у вашому браузері. Ми не запитуємо дані вашої банківської картки.</p>
    <p>Для уточнення чи видалення персональних даних зверніться до <a class="textLink" href="https://t.me/${shop.manager}" target="_blank" rel="noopener">менеджера</a>.</p></div>`,
  );
}
function mobileMenu() {
  openPanel(
    'Меню',
    `<div class="mobileMenu">
    <button data-act="collection" data-id="all">Каталог ${icon('arrow')}</button>
    <button data-act="collection" data-id="new">Новинки</button>
    <button data-act="collection" data-id="sale">Знижки</button>
    <button data-act="delivery">Доставка та оплата</button>
    <button data-act="contacts">Контакти</button></div>`,
  );
}
async function init() {
  try {
    const res = await fetch('/api/shop');
    if (!res.ok) throw new Error();
    const data = await res.json();
    if (modal.open && shop) return;
    shop = data;
    products = shop.products;
    $('#botLink').href = 'https://t.me/' + shop.bot;
    const available = new Set(products.map((p) => p.category));
    categories = [
      'Усі товари',
      ...Object.keys(categoryIcons).filter((c) => available.has(c)),
      ...[...available].filter((c) => !Object.hasOwn(categoryIcons, c)),
    ];
    favorites = new Set(read('favorites').filter((id) => product(id)));
    cart = read('cart').filter(
      (i) => product(i?.id)?.sizes.includes(i.size) && Number.isInteger(i.qty) && i.qty >= 1 && i.qty <= 10,
    );
    if (!categories.includes(category)) category = categories[0];
    $('#categories').innerHTML = categoryButtons();
    $('#catalogMenu').innerHTML = categoryButtons();
    render();
  } catch {
    if (products.length) return;
    $('#products').innerHTML =
      '<div class="empty"><h3>Не вдалося завантажити каталог</h3><a class="secondary" href="/">Спробувати знову</a></div>';
  }
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  const act = btn?.dataset.act,
    id = btn?.dataset.id;
  if (act !== 'categories') hideMenu();
  if (!btn || !shop || sending) return;
  switch (act) {
    case 'prev':
      changeSlide(slide - 1);
      break;
    case 'next':
      changeSlide(slide + 1);
      break;
    case 'slide':
      changeSlide(+id);
      break;
    case 'hero':
      collection(slides[slide][4]);
      break;
    case 'categories': {
      const menu = $('#catalogMenu');
      menu.hidden = !menu.hidden;
      btn.setAttribute('aria-expanded', String(!menu.hidden));
      break;
    }
    case 'category':
      if (btn.closest('#catalogMenu')) collection(id);
      else {
        category = id;
        render();
      }
      break;
    case 'collection':
      collection(id);
      break;
    case 'reset':
      reset();
      render();
      break;
    case 'search':
      $('.header').classList.toggle('searchOpen');
      if ($('.header').classList.contains('searchOpen')) search.focus();
      break;
    case 'clearSearch':
      search.value = '';
      render();
      search.focus();
      break;
    case 'menu':
      mobileMenu();
      break;
    case 'delivery':
      delivery();
      break;
    case 'privacy':
      privacy();
      break;
    case 'contacts':
      contacts();
      break;
    case 'close':
      close();
      break;
    case 'favorites':
      collection(favoriteView ? 'all' : 'favorites');
      break;
    case 'filters':
      filterPanel();
      break;
    case 'clearFilters':
      filters = {};
      render();
      close();
      break;
    case 'heart':
      if (favorites.has(id)) favorites.delete(id);
      else favorites.add(id);
      btn.setAttribute('aria-pressed', favorites.has(id));
      if (modal.open) btn.outerHTML = heart(product(id));
      render();
      break;
    case 'more':
      visibleCount += 24;
      render();
      break;
    case 'thumb':
      gallery(+id);
      break;
    case 'gprev':
      gallery(photoIndex - 1);
      break;
    case 'gnext':
      gallery(photoIndex + 1);
      break;
    case 'item':
      showProduct(id);
      break;
    case 'size':
      selectedSize = id;
      $$('.detail .sizes button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === id));
      $('#sizeError').hidden = true;
      break;
    case 'add':
      add();
      break;
    case 'plus':
      changeQty(+id, 1);
      break;
    case 'minus':
      changeQty(+id, -1);
      break;
    case 'remove':
      changeQty(+id, 0);
      break;
    case 'cart':
      showCart();
      break;
    case 'checkout':
      checkout();
      break;
    case 'copy':
      copyNumber(btn);
      break;
  }
});
init();

async function checkCatalog() {
  if (document.hidden || modal.open || !shop) return;
  try {
    const state = await (await fetch('/api/version')).json();
    if (state.version !== shop.version) await init();
  } catch {}
}
setInterval(checkCatalog, 12000);
document.addEventListener('visibilitychange', checkCatalog);
