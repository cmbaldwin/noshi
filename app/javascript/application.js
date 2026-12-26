// Configure your import map in config/importmap.rb.
//
// Page behaviour lives in Stimulus controllers. Do not bootstrap anything from a
// `turbo:load` listener: this file is a deferred module, so in production Turbo
// often starts after the page has loaded and never fires the first `turbo:load`.
// Stimulus connects either way. test/javascript/smoke.test.mjs guards this.
import "@hotwired/turbo-rails";
import "controllers";
