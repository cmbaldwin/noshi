import { Controller } from "@hotwired/stimulus";
import { loadFonts, loadImage, render } from "noshi_canvas";

// Draws a saved noshi from its settings. Usage: <canvas data-controller="noshi-thumb">
export default class extends Controller {
  static values = { state: Object, url: String };

  async connect() {
    const state = this.stateValue;
    const [image] = await Promise.all([
      loadImage(this.urlValue).catch(() => null),
      loadFonts(state.omotegaki, ...state.names),
    ]);
    render(this.element, state, image, 640);
  }
}
