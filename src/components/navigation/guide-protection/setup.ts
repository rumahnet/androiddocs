const PIN_KEY = "penyadap_guide_pin";
const UNLOCKED_KEY = "penyadap_guide_unlocked";
const DEFAULT_PIN = "3232";
const PIN_REGEX = /^\d{4}$/;

function getStoredPin(): string {
  try {
    const raw = localStorage.getItem(PIN_KEY);

    if (raw && PIN_REGEX.test(raw)) {
      return raw;
    }

    localStorage.setItem(PIN_KEY, DEFAULT_PIN);
    return DEFAULT_PIN;
  } catch {
    return DEFAULT_PIN;
  }
}

function setStoredPin(pin: string): void {
  try {
    localStorage.setItem(PIN_KEY, pin);
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

function setUnlockedState(unlocked: boolean): void {
  try {
    if (unlocked) {
      localStorage.setItem(UNLOCKED_KEY, "true");
      document.documentElement.setAttribute("data-guide-unlocked", "true");
    } else {
      localStorage.removeItem(UNLOCKED_KEY);
      document.documentElement.removeAttribute("data-guide-unlocked");
    }
  } catch {
    if (unlocked) {
      document.documentElement.setAttribute("data-guide-unlocked", "true");
    } else {
      document.documentElement.removeAttribute("data-guide-unlocked");
    }
  }
}

function syncContentInert(root: HTMLElement): void {
  const isUnlocked = document.documentElement.getAttribute("data-guide-unlocked") === "true";
  const proseWrap = root.querySelector<HTMLElement>("[data-guide-content]");

  if (!proseWrap) return;

  if (isUnlocked) {
    proseWrap.removeAttribute("inert");
  } else {
    proseWrap.setAttribute("inert", "");
  }
}

function setupPinInputs(
  inputs: HTMLInputElement[],
  onComplete?: () => void
): { getValue: () => string; clear: () => void; setMask: (masked: boolean) => void } {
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

      if (inputs.every((field) => field.value.length === 1) && onComplete) {
        onComplete();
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

      if (pasted.length >= inputs.length && onComplete) {
        onComplete();
      }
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

  getStoredPin();
  syncContentInert(root);

  const unlockForm = root.querySelector<HTMLFormElement>("[data-guide-unlock-form]");
  const pinInputs = Array.from(root.querySelectorAll<HTMLInputElement>("[data-guide-pin-digit]"));
  const pinFeedback = root.querySelector<HTMLElement>("[data-guide-pin-feedback]");
  const toggleVisibilityBtn = root.querySelector<HTMLButtonElement>("[data-guide-toggle-pin]");

  const lockBtn = root.querySelector<HTMLButtonElement>("[data-guide-lock]");
  const changeToggleButtons = Array.from(
    root.querySelectorAll<HTMLButtonElement>("[data-guide-change-toggle]")
  );
  const changePanel = root.querySelector<HTMLElement>("[data-guide-change-panel]");
  const changeForm = root.querySelector<HTMLFormElement>("[data-guide-change-form]");
  const changeCancelBtn = root.querySelector<HTMLButtonElement>("[data-guide-change-cancel]");
  const changeFeedback = root.querySelector<HTMLElement>("[data-guide-change-feedback]");

  const currentPinInput = root.querySelector<HTMLInputElement>("[data-guide-current-pin]");
  const newPinInput = root.querySelector<HTMLInputElement>("[data-guide-new-pin]");
  const confirmPinInput = root.querySelector<HTMLInputElement>("[data-guide-confirm-pin]");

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

  unlockForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const entered = pinGroup.getValue();

    if (!PIN_REGEX.test(entered)) {
      setFeedback(pinFeedback, "Masukkan 4 digit angka PIN terlebih dahulu.", "error");
      const firstEmpty = pinInputs.find((i) => !i.value) ?? pinInputs[0];

      firstEmpty?.focus();
      return;
    }

    if (entered !== getStoredPin()) {
      setFeedback(
        pinFeedback,
        "PIN tidak sesuai. Periksa kembali PIN Anda atau hubungi WhatsApp 6285111426625.",
        "error"
      );
      pinGroup.clear();
      pinInputs[0]?.focus();
      return;
    }

    setFeedback(pinFeedback, "", "");
    pinGroup.clear();
    setUnlockedState(true);
    syncContentInert(root);

    if (changePanel) {
      changePanel.hidden = true;
    }
  });

  lockBtn?.addEventListener("click", () => {
    setUnlockedState(false);
    syncContentInert(root);

    if (changePanel) {
      changePanel.hidden = true;
    }

    setFeedback(changeFeedback, "", "");
    setFeedback(pinFeedback, "", "");
    pinInputs[0]?.focus();
  });

  const openChangePanel = (open: boolean) => {
    if (!changePanel) return;
    changePanel.hidden = !open;
    setFeedback(changeFeedback, "", "");

    if (open) {
      currentPinInput?.focus();
    } else {
      changeForm?.reset();
    }
  };

  changeToggleButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextOpen = changePanel ? Boolean(changePanel.hidden) : true;

      openChangePanel(nextOpen);
    });
  });

  changeCancelBtn?.addEventListener("click", () => {
    openChangePanel(false);
  });

  [currentPinInput, newPinInput, confirmPinInput].forEach((input) => {
    input?.addEventListener("input", () => {
      input.value = input.value.replace(/\D/g, "").slice(0, 4);
    });
  });

  changeForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const current = currentPinInput?.value.trim() ?? "";
    const next = newPinInput?.value.trim() ?? "";
    const confirm = confirmPinInput?.value.trim() ?? "";

    if (current !== getStoredPin()) {
      setFeedback(changeFeedback, "PIN saat ini tidak sesuai.", "error");
      currentPinInput?.focus();
      return;
    }

    if (!PIN_REGEX.test(next)) {
      setFeedback(changeFeedback, "PIN baru harus terdiri dari 4 angka.", "error");
      newPinInput?.focus();
      return;
    }

    if (next !== confirm) {
      setFeedback(changeFeedback, "Konfirmasi PIN baru tidak cocok.", "error");
      confirmPinInput?.focus();
      return;
    }

    setStoredPin(next);
    changeForm.reset();
    setFeedback(
      changeFeedback,
      "PIN berhasil diperbarui dan disimpan untuk perangkat ini.",
      "success"
    );
  });
}

export function setupAllGuideProtection(): void {
  document.querySelectorAll<HTMLElement>("[data-guide-protection]").forEach(setupGuideProtection);
}
