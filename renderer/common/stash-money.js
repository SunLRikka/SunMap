const cashText = n => Number(n).toLocaleString('en-US').replace(/,/g, ' ');

export function stashMoney(cash) {
  return cash ? `<small class="stash-money">₽ ${cashText(cash.rub)}　€ ${cashText(cash.eur)}　$ ${cashText(cash.usd)}</small>` : '';
}
