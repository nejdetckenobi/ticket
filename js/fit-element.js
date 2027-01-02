// Shrinks the text of an element until it fits. Sizes are in ticket units.
export function fitElement(element, { max, min }) {
  let size = max;

  element.style.fontSize = `calc(${size} * var(--unit))`;
  while (element.scrollWidth > element.clientWidth && size > min) {
    size -= 1;
    element.style.fontSize = `calc(${size} * var(--unit))`;
  }
}
