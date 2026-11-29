const TOKEN_KEY = "penyadap_guide_token";
const PIN_REGEX = /^\d{4}$/;

function getFallbackToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function setFallbackToken(token: string | null): void {
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_KEY, token);
    } else {
      sessionStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

async function hydrateLockedViewWithToken(token: string): Promise<boolean> {
  try {
    const response = await fetch(window.location.href, {
      headers: {
        "X-Guide-Token": token,
      },
      credentials: "same-origin",
    });

    if (!response.ok) return false;

    const html = await response.text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    const nextProtection = doc.querySelector<HTMLElement>("[data-guide-protection]");

    if (nextProtection?.dataset.guideUnlocked !== "true") {
      setFallbackToken(null);
      return false;
    }

    const nextShell = doc.querySelector(".docs-shell");
    const currentShell = document.querySelector(".docs-shell");

    if (nextShell && currentShell) {
      currentShell.replaceWith(nextShell);
      setupAllGuideProtection();
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

function setupPinInputs(inputs: HTMLInputElement[]): {
  getValue: () => string;
  clear: () => void;
  setMask: (masked: boolean) => void;
} {
  inputs.forEach((input, index) => {
    input.addEventListener("input", () => {
      const cleaned = input.value.replace(/\D/g, "");

      if (cleaned.length > 1) {
        const chars = cleaned.slice(0, inputs.length).split("");

        chars.forEach((char, offset) => {
          if (inputs[index + offset]) {
            inputs[index + offset].value = char;
          }
        });
        const nextIndex = Math.min(index + chars.length, inputs.length - 1);

        inputs[nextIndex]?.focus();
      } else {
        input.value = cleaned;

        if (cleaned && index < inputs.length - 1) {
          inputs[index + 1]?.focus();
        }
      }
    });

    input.addEventListener("keydown", (event) => {
      if (event.key === "Backspace" && !input.value && index > 0) {
        inputs[index - 1].value = "";
        inputs[index - 1].focus();
      } else if (event.key === "ArrowLeft" && index > 0) {
        event.preventDefault();
        inputs[index - 1].focus();
      } else if (event.key === "ArrowRight" && index < inputs.length - 1) {
        event.preventDefault();
        inputs[index + 1].focus();
      }
    });

    input.addEventListener("paste", (event) => {
      const pasted = event.clipboardData?.getData("text")?.replace(/\D/g, "") ?? "";

      if (!pasted) return;
      event.preventDefault();

      pasted
        .slice(0, inputs.length)
        .split("")
        .forEach((char, idx) => {
          if (inputs[idx]) inputs[idx].value = char;
        });

      const target = Math.min(pasted.length, inputs.length) - 1;

      if (target >= 0) inputs[target]?.focus();
    });
  });

  return {
    getValue: () => inputs.map((i) => i.value.trim()).join(""),
    clear: () => {
      inputs.forEach((i) => {
        i.value = "";
      });
    },
    setMask: (masked: boolean) => {
      inputs.forEach((i) => {
        i.type = masked ? "password" : "text";
      });
    },
  };
}

function setupGuideProtection(root: HTMLElement): void {
  if (root.dataset.guideInit === "true") return;
  root.dataset.guideInit = "true";

  if (root.dataset.guideUnlocked === "false") {
    const fallbackToken = getFallbackToken();

    if (fallbackToken) {
      void hydrateLockedViewWithToken(fallbackToken);
    }
  }

  const unlockForm = root.querySelector<HTMLFormElement>("[data-guide-unlock-form]");
  const pinInputs = Array.from(root.querySelectorAll<HTMLInputElement>("[data-guide-pin-digit]"));
  const pinFeedback = root.querySelector<HTMLElement>("[data-guide-pin-feedback]");
  const toggleVisibilityBtn = root.querySelector<HTMLButtonElement>("[data-guide-toggle-pin]");
  const submitBtn = unlockForm?.querySelector<HTMLButtonElement>('button[type="submit"]');
  const lockBtn = root.querySelector<HTMLButtonElement>("[data-guide-lock]");

  let isMasked = true;
  const pinGroup = setupPinInputs(pinInputs);

  const setFeedback = (el: HTMLElement | null, message: string, tone: "error" | "success" | "") => {
    if (!el) return;
    el.textContent = message;

    if (tone) {
      el.dataset.tone = tone;
    } else {
      delete el.dataset.tone;
    }
  };

  if (toggleVisibilityBtn) {
    toggleVisibilityBtn.addEventListener("click", () => {
      isMasked = !isMasked;
      pinGroup.setMask(isMasked);
      toggleVisibilityBtn.setAttribute("aria-pressed", String(!isMasked));
      toggleVisibilityBtn.textContent = isMasked ? "Tampilkan" : "Sembunyikan";
    });
  }

  unlockForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const entered = pinGroup.getValue();

    if (!PIN_REGEX.test(entered)) {
      setFeedback(pinFeedback, "Masukkan 4 digit angka PIN terlebih dahulu.", "error");
      const firstEmpty = pinInputs.find((i) => !i.value) ?? pinInputs[0];

      firstEmpty?.focus();
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
    }

    try {
      const response = await fetch("/api/guide-auth", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        credentials: "same-origin",
        body: JSON.stringify({ pin: entered }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        error?: string;
      };

      if (!response.ok || !data.ok) {
        setFeedback(
          pinFeedback,
          data.error ||
            "PIN tidak sesuai. Periksa kembali PIN Anda atau hubungi WhatsApp 6285111426625.",
          "error"
        );
        pinGroup.clear();
        pinInputs[0]?.focus();
        return;
      }

      if (data.token) {
        setFallbackToken(data.token);
      }

      setFeedback(pinFeedback, "PIN terverifikasi. Memuat panduan...", "success");
      window.location.reload();
    } catch {
      setFeedback(pinFeedback, "Terjadi gangguan jaringan. Silakan coba lagi.", "error");
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
      }
    }
  });

  lockBtn?.addEventListener("click", async () => {
    setFallbackToken(null);
    try {
      await fetch("/api/guide-auth", {
        method: "DELETE",
        credentials: "same-origin",
      });
    } finally {
      window.location.reload();
    }
  });
}

export function setupAllGuideProtection(): void {
  document.querySelectorAll<HTMLElement>("[data-guide-protection]").forEach(setupGuideProtection);
}
