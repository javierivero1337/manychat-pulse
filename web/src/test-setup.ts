import "@testing-library/jest-dom/vitest";

// jsdom lacks ResizeObserver; Radix popper (tooltips) measures with it.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
