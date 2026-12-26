import { Controller } from "@hotwired/stimulus";
import { PAPERS, isPortrait, layout, loadFonts, loadImage, render, toJPEG } from "noshi_canvas";

// Which cords suit an occasion, by the occasion's usual cord. A plain red band
// or blank paper is fine for anything but condolences.
const SUITABLE = {
  bow: ["bow", "line", "blank"],
  cut: ["cut", "line", "blank"],
  condolence: ["condolence", "blank"],
};

// The generator. The form holds all the state; every change redraws the canvas.
export default class extends Controller {
  static targets = [
    "stage", "paperOption", "sheet", "canvas", "handle", "omotegaki", "nameRow", "name", "addName",
    "design", "omotegakiSize", "fontSize", "omotegakiY", "namesY", "paperInfo",
    "knotHint", "mismatch", "mismatchText", "preprinted", "status", "action", "occasion",
  ];
  static values = {
    kinds: Object, // occasion => usual cord
    messages: Object,
    designChosen: Boolean, // the user picked a design, so don't change it for them
    imageStorage: Boolean,
    saveUrl: String,
  };

  connect() {
    this.resizeObserver = new ResizeObserver(() => this.draw());
    this.resizeObserver.observe(this.stageTarget);
    this.refresh();
  }

  disconnect() {
    this.resizeObserver.disconnect();
  }

  // --- Form events ---------------------------------------------------------

  refresh() {
    this.showDesignsForPaper();
    this.checkOccasion();
    this.showNameRows();
    this.draw();
  }

  pickOccasion(event) {
    const value = event.currentTarget.dataset.occasion ?? event.currentTarget.value;
    if (!value) return;
    this.omotegakiTarget.value = value;
    this.refresh();
  }

  pickDesign() {
    this.designChosenValue = true;
    this.refresh();
  }

  switchDesign() {
    this.selectKind(this.kindsValue[this.omotegakiTarget.value.trim()]);
    this.refresh();
  }

  addName() {
    const next = this.nameRowTargets.find((row) => row.hidden);
    if (!next) return;
    next.hidden = false;
    next.querySelector("input").focus();
    this.addNameTarget.hidden = !this.nameRowTargets.some((row) => row.hidden);
  }

  move(event) {
    delete event.currentTarget.dataset.auto;
    this.draw();
  }

  resetPositions() {
    this.omotegakiYTarget.dataset.auto = "true";
    this.namesYTarget.dataset.auto = "true";
    this.draw();
  }

  ignoreSubmit(event) {
    event.preventDefault();
  }

  // --- State ---------------------------------------------------------------

  get paperSize() {
    return this.paperOptionTargets.find((radio) => radio.checked).value;
  }

  get design() {
    return this.designTargets.find((radio) => radio.checked);
  }

  get state() {
    const position = (input) => (input.dataset.auto ? null : Number(input.value));
    return {
      paperSize: this.paperSize,
      omotegaki: this.omotegakiTarget.value,
      names: this.nameTargets.map((input) => input.value),
      omotegakiSize: Number(this.omotegakiSizeTarget.value),
      fontSize: Number(this.fontSizeTarget.value),
      omotegakiY: position(this.omotegakiYTarget),
      namesY: position(this.namesYTarget),
      preprinted: this.design.dataset.preprinted === "true",
    };
  }

  // What we store for a saved noshi; Noshi.from reads it back.
  get settings() {
    const state = this.state;
    const settings = {
      paper_size: state.paperSize,
      ntype: this.design.value,
      omotegaki: state.omotegaki,
      omotegaki_size: state.omotegakiSize,
      font_size: state.fontSize,
      names: state.names,
      omotegaki_y: state.omotegakiY,
      names_y: state.namesY,
    };
    // Community designs are identified by id; their position in the list changes.
    if (this.design.dataset.backgroundId) settings.background_id = this.design.dataset.backgroundId;
    return settings;
  }

  // --- Designs and occasions -----------------------------------------------

  get availableDesigns() {
    return this.designTargets.filter((radio) => !radio.disabled);
  }

  showDesignsForPaper() {
    const orientation = isPortrait(this.paperSize) ? "portrait" : "landscape";
    const kind = this.design?.dataset.kind;
    this.designTargets.forEach((radio) => {
      const suits = radio.dataset.orientation === orientation;
      radio.disabled = !suits;
      radio.closest("label").hidden = !suits;
    });
    if (!this.design || this.design.disabled) this.selectKind(kind);
  }

  selectKind(kind) {
    const designs = this.availableDesigns;
    (designs.find((radio) => radio.dataset.kind === kind) ?? designs[0]).checked = true;
  }

  // Keep the cord appropriate: follow the occasion until the user picks a design
  // themselves, then only point out a mismatch.
  checkOccasion() {
    const occasion = this.omotegakiTarget.value.trim();
    const wanted = this.kindsValue[occasion];
    const mismatched = () => {
      const kind = this.design.dataset.kind; // community designs have none
      return Boolean(wanted && kind && !SUITABLE[wanted].includes(kind));
    };
    if (mismatched() && !this.designChosenValue) this.selectKind(wanted);

    this.mismatchTarget.hidden = !mismatched();
    if (wanted) this.mismatchTextTarget.textContent = this.messagesValue[`suggest_${wanted}`];
    this.knotHintTarget.textContent = this.design.dataset.hint ?? "";
    this.preprintedTarget.hidden = this.design.dataset.preprinted !== "true";
    this.occasionTargets.forEach((chip) =>
      chip.setAttribute("aria-pressed", chip.dataset.occasion === occasion)
    );
  }

  showNameRows() {
    this.nameRowTargets.forEach((row, i) => {
      if (i > 0 && row.querySelector("input").value) row.hidden = false;
    });
    this.addNameTarget.hidden = !this.nameRowTargets.some((row) => row.hidden);
  }

  // --- Drawing -------------------------------------------------------------

  async draw() {
    const ticket = (this.ticket = (this.ticket ?? 0) + 1);
    const url = this.design.dataset.url;
    const { omotegaki, names } = this.state;
    const [image] = await Promise.all([
      loadImage(url).catch(() => null),
      loadFonts(omotegaki, ...names),
    ]);
    // A newer change is already being drawn, or we left the page.
    if (ticket !== this.ticket || !this.element.isConnected) return;
    this.setStatus(image ? "" : this.messagesValue.image_failed, !image);

    const state = this.state;
    const paper = PAPERS[state.paperSize];
    const scale = Math.min(
      this.stageTarget.clientWidth / paper.width,
      this.stageTarget.clientHeight / paper.height
    );
    if (scale <= 0) return;

    this.sheetTarget.style.width = `${Math.floor(paper.width * scale)}px`;
    this.sheetTarget.style.aspectRatio = `${paper.width} / ${paper.height}`;
    const placed = render(
      this.canvasTarget, state, image,
      Math.floor(paper.width * scale) * Math.min(window.devicePixelRatio || 1, 3)
    );
    this.placeHandles(placed);
    this.paperInfoTarget.textContent =
      `${state.paperSize} · ${paper.mm.join(" × ")} mm · ${paper.width} × ${paper.height} px`;
    this.canvasTarget.setAttribute(
      "aria-label",
      [this.messagesValue.preview, state.omotegaki, ...state.names].filter(Boolean).join(" ")
    );
    this.canvasTarget.dataset.drawn = ticket;
  }

  // Invisible buttons over the text make it draggable and keyboard-movable.
  placeHandles(placed) {
    this.handleTargets.forEach((handle) => {
      const block = placed[handle.dataset.block];
      handle.hidden = !block;
      if (!block) return;
      const halfWidth = (block.lines.length * block.spacing) / 2 + block.fontSize * 0.15;
      const left = placed.columns[0] - halfWidth;
      const right = placed.columns.at(-1) + halfWidth;
      handle.style.left = `${(left / placed.width) * 100}%`;
      handle.style.width = `${((right - left) / placed.width) * 100}%`;
      handle.style.top = `${(block.y / placed.height) * 100}%`;
      handle.style.height = `${(block.height / placed.height) * 100}%`;

      // Keep the slider on the automatic position until it is moved.
      const slider = this.sliderFor(handle);
      if (slider.dataset.auto) slider.value = Math.round((block.y / placed.height) * 1000);
    });
  }

  sliderFor(handle) {
    return handle.dataset.block === "names" ? this.namesYTarget : this.omotegakiYTarget;
  }

  startDrag(event) {
    event.preventDefault();
    const handle = event.currentTarget;
    const slider = this.sliderFor(handle);
    const startY = event.clientY;
    const start = Number(slider.value);
    const height = this.canvasTarget.clientHeight;
    handle.focus({ preventScroll: true });
    handle.setPointerCapture(event.pointerId);

    const drag = (e) => this.moveTo(slider, start + ((e.clientY - startY) / height) * 1000);
    const stop = () => {
      handle.removeEventListener("pointermove", drag);
      handle.removeEventListener("pointerup", stop);
      handle.removeEventListener("pointercancel", stop);
    };
    handle.addEventListener("pointermove", drag);
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
  }

  nudge(event) {
    const step = { ArrowUp: -5, ArrowDown: 5 }[event.key];
    if (!step) return;
    event.preventDefault();
    const slider = this.sliderFor(event.currentTarget);
    this.moveTo(slider, Number(slider.value) + step);
  }

  moveTo(slider, value) {
    // Stop at the paper's edge, so the slider never runs ahead of the text.
    const placed = layout(this.state);
    const block = slider === this.namesYTarget ? placed.names : placed.omotegaki;
    const lowest = 1000 - ((block?.height ?? 0) / placed.height) * 1000;
    delete slider.dataset.auto;
    slider.value = Math.round(Math.min(Math.max(value, 0), lowest));
    this.draw();
  }

  // --- Output --------------------------------------------------------------

  download() {
    return this.perform(async () => {
      const url = URL.createObjectURL(await this.jpeg());
      const link = document.createElement("a");
      link.href = url;
      link.download = this.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return this.messagesValue.downloaded;
    });
  }

  print() {
    return this.perform(async () => {
      const url = URL.createObjectURL(await this.jpeg());
      const [width, height] = PAPERS[this.paperSize].mm;
      const sheet = document.createElement("div");
      sheet.className = "print-sheet";
      const style = document.createElement("style");
      style.textContent = `@page { size: ${width}mm ${height}mm; margin: 0 }`;
      const image = new Image();
      image.alt = "";
      image.src = url;
      sheet.append(style, image);
      await image.decode();
      document.querySelectorAll(".print-sheet").forEach((old) => old.remove());
      document.body.append(sheet);
      window.print();
      return "";
    });
  }

  save() {
    return this.perform(async () => {
      const payload = { settings: this.settings };
      // Storing the finished image is part of the paid plan.
      if (this.imageStorageValue) payload.rendered_image = await this.dataUrl(await this.jpeg());
      const response = await fetch(this.saveUrlValue, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "X-CSRF-Token": document.querySelector('meta[name="csrf-token"]')?.content ?? "",
        },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(`Save failed: ${response.status}`);
      window.location.href = (await response.json()).redirect;
      return "";
    });
  }

  jpeg() {
    return toJPEG(this.state, this.design.dataset.url);
  }

  dataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  get filename() {
    const occasion = this.omotegakiTarget.value.trim().replace(/[\\/:*?"<>|\s]+/g, "_");
    return `${["noshi", occasion, this.paperSize].filter(Boolean).join("-")}.jpg`;
  }

  async perform(task) {
    this.actionTargets.forEach((button) => (button.disabled = true));
    this.setStatus(this.messagesValue.working);
    try {
      this.setStatus(await task());
    } catch (error) {
      console.error(error);
      this.setStatus(this.messagesValue.failed, true);
    } finally {
      this.actionTargets.forEach((button) => (button.disabled = false));
    }
  }

  setStatus(message, isError = false) {
    this.statusTarget.textContent = message;
    this.statusTarget.classList.toggle("is-error", isError);
  }
}
