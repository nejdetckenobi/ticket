import ar from "./locales/ar.js";
import de from "./locales/de.js";
import es from "./locales/es.js";
import fr from "./locales/fr.js";
import ja from "./locales/ja.js";
import ko from "./locales/ko.js";
import ru from "./locales/ru.js";
import tr from "./locales/tr.js";
import zh from "./locales/zh.js";

// The English text is the key, so English needs no file of its own.
const LOCALES = { en: {}, ar, de, es, fr, ja, ko, ru, tr, zh };
const TRANSLATED_ATTRIBUTES = ["aria-label", "placeholder", "alt"];

let language = "en";
let staticTexts = null;

export function isLanguage(value) {
  return Object.hasOwn(LOCALES, value);
}

export function getBrowserLanguage() {
  return navigator.languages
    .map((tag) => tag.split("-")[0].toLowerCase())
    .find(isLanguage) ?? "en";
}

export function t(text, values = {}) {
  return (LOCALES[language][text] ?? text)
    .replace(/\{(\w+)\}/g, (_, name) => values[name]);
}

// Runs before the page shows anything dynamic, such as a guest's name.
function findStaticTexts() {
  const texts = [];
  const add = (value, set) => {
    const text = value.replace(/\s+/g, " ").trim();
    if (Object.hasOwn(tr, text)) texts.push({ text, set });
  };

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode());) {
    const textNode = node;
    add(textNode.data, (value) => { textNode.data = value; });
  }
  for (const name of TRANSLATED_ATTRIBUTES) {
    for (const element of document.querySelectorAll(`[${name}]`)) {
      add(element.getAttribute(name), (value) => {
        element.setAttribute(name, value);
      });
    }
  }

  return texts;
}

export function setLanguage(newLanguage) {
  language = newLanguage;
  document.documentElement.lang = language;
  document.documentElement.dir = language === "ar" ? "rtl" : "ltr";

  staticTexts ??= findStaticTexts();
  staticTexts.forEach(({ text, set }) => set(t(text)));
}
