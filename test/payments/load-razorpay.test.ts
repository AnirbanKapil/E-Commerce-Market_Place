import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadRazorpay } from "@/lib/payments/loadRazorpay";

const CHECKOUT_URL = "https://checkout.razorpay.com/v1/checkout.js";

type Listener = () => void;

function createScriptStub() {
  const listeners = new Map<string, Set<Listener>>();
  return {
    src: "",
    async: false,
    remove: vi.fn(),
    addEventListener: vi.fn((type: string, listener: Listener) => {
      const set = listeners.get(type) ?? new Set<Listener>();
      set.add(listener);
      listeners.set(type, set);
    }),
    removeEventListener: vi.fn((type: string, listener: Listener) => {
      listeners.get(type)?.delete(listener);
    }),
    dispatch(type: string) {
      for (const listener of [...(listeners.get(type) ?? [])]) listener();
    },
  };
}

type ScriptStub = ReturnType<typeof createScriptStub>;

function setupBrowser(initialScripts: ScriptStub[] = []) {
  const scripts = [...initialScripts];
  const appendChild = vi.fn((script: ScriptStub) => {
    scripts.push(script);
    return script;
  });
  const createElement = vi.fn(() => createScriptStub());
  const querySelector = vi.fn((selector: string) =>
    scripts.find((script) => selector === `script[src="${script.src}"]`) ?? null,
  );
  const windowStub: { Razorpay?: unknown } = {};

  vi.stubGlobal("window", windowStub);
  vi.stubGlobal("document", {
    querySelector,
    createElement,
    head: { appendChild },
  });

  return { scripts, appendChild, createElement, querySelector, windowStub };
}

describe("loadRazorpay", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns false when not running in a browser", async () => {
    await expect(loadRazorpay()).resolves.toBe(false);
  });

  it("returns true without inserting a script when Razorpay is already available", async () => {
    const { querySelector, createElement, windowStub } = setupBrowser();
    windowStub.Razorpay = class {};

    await expect(loadRazorpay()).resolves.toBe(true);
    expect(querySelector).not.toHaveBeenCalled();
    expect(createElement).not.toHaveBeenCalled();
  });

  it("loads the checkout script and resolves true when it becomes available", async () => {
    const { scripts, appendChild, createElement, windowStub } = setupBrowser();

    const pending = loadRazorpay();
    expect(createElement).toHaveBeenCalledOnce();
    expect(appendChild).toHaveBeenCalledOnce();
    expect(scripts).toHaveLength(1);
    expect(scripts[0].src).toBe(CHECKOUT_URL);
    expect(scripts[0].async).toBe(true);

    windowStub.Razorpay = class {};
    scripts[0].dispatch("load");

    await expect(pending).resolves.toBe(true);
  });

  it("shares a single loading operation across concurrent calls", async () => {
    const { scripts, appendChild, createElement, windowStub } = setupBrowser();

    const first = loadRazorpay();
    const second = loadRazorpay();

    expect(createElement).toHaveBeenCalledOnce();
    expect(appendChild).toHaveBeenCalledOnce();

    windowStub.Razorpay = class {};
    scripts[0].dispatch("load");

    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
  });

  it("reuses an existing checkout script instead of inserting a duplicate", async () => {
    const existing = createScriptStub();
    existing.src = CHECKOUT_URL;
    const { scripts, appendChild, createElement, windowStub } = setupBrowser([existing]);

    const pending = loadRazorpay();

    expect(createElement).not.toHaveBeenCalled();
    expect(appendChild).not.toHaveBeenCalled();
    expect(scripts).toEqual([existing]);

    windowStub.Razorpay = class {};
    existing.dispatch("load");

    await expect(pending).resolves.toBe(true);
  });

  it("resolves false and removes the script when loading fails", async () => {
    const { scripts } = setupBrowser();

    const pending = loadRazorpay();
    scripts[0].dispatch("error");

    await expect(pending).resolves.toBe(false);
    expect(scripts[0].remove).toHaveBeenCalledOnce();
  });

  it("resolves false when the script loads without exposing Razorpay", async () => {
    const { scripts } = setupBrowser();

    const pending = loadRazorpay();
    scripts[0].dispatch("load");

    await expect(pending).resolves.toBe(false);
    expect(scripts[0].remove).toHaveBeenCalledOnce();
  });
});
