// Η σελίδα με τους σταθμούς QR για τύπωμα.
/* global qrcode */
import { STATIONS } from './logic.js';
import { translatePage } from './lang.js';
translatePage();
document.querySelector('header button').onclick = () => print();
document.querySelector('main').append(...Object.entries(STATIONS).map(([kind, s]) => {
  const q = qrcode(1, 'M');
  q.addData(`CS-${kind.toUpperCase()}`, 'Alphanumeric'); q.make();
  const a = document.createElement('article');
  a.innerHTML = `<h2></h2>${q.createSvgTag({ cellSize: 8, margin: 16, scalable: true })}<p></p>`;
  a.querySelector('h2').textContent = s.name;
  a.querySelector('p').textContent = s.gives;
  return a;
}));
