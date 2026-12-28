// Pobieranie partii: skoczek obskakuje planszę i zostawia ślad, a na wyświetlaczu widać, co się pobiera.
// Liczba zajętych pól zależy od prawdziwego postępu; okno znika od razu po pobraniu, niczego nie przedłuża.
import { knightTour } from "./knight.js";

const W = 8, H = 4;
export function knightLoader(delay = 350) {
  const path = knightTour(W, H);
  let root = null, at = 0, goal = 2, text = "", timer = 0;
  const show = () => {
    root = document.createElement("div");
    root.className = "kn-back";
    root.innerHTML = `<div class="kn" role="status"><div class="kn-lcd"><span></span></div><div class="kn-bd" aria-hidden="true">${Array.from({ length: W * H }, (_, i) => `<i class="${(i % W + Math.floor(i / W)) % 2 ? "d" : ""}"></i>`).join("")}<b class="kn-n"></b></div></div>`;
    document.body.append(root);
    // Skoczek z zestawu bierek bieżącego motywu.
    const probe = document.createElement("div");
    probe.className = "bd hidden"; probe.innerHTML = '<span class="pc wN"></span>';
    root.append(probe);
    root.querySelector(".kn-n").style.backgroundImage = getComputedStyle(probe.firstChild).backgroundImage;
    probe.remove();
    label(); place();
    timer = setInterval(() => { if (at < goal) { at++; place(); } }, 240);
  };
  const label = () => { if (root) root.querySelector(".kn-lcd span").textContent = text; };
  const place = () => {
    const [x, y] = path[at], n = root.querySelector(".kn-n");
    n.style.setProperty("--x", x); n.style.setProperty("--y", y);
    root.querySelectorAll(".kn-bd i")[y * W + x].classList.add("on");
    if (at) { n.classList.remove("hop"); void n.offsetWidth; n.classList.add("hop"); }
  };
  const wait = setTimeout(show, delay); // szybkie pobranie nie mruga oknem
  return {
    update(done, total, t) {
      text = t;
      goal = Math.max(goal, total ? Math.round(Math.min(1, done / total) * (path.length - 1)) : 2);
      label();
    },
    hide() { clearTimeout(wait); clearInterval(timer); root?.remove(); root = null; },
  };
}
