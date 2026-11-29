import type { APIRoute } from "astro";
import {
  buildGuideSessionCookie,
  clearFailedAttempts,
  isRateLimited,
  isValidPinFormat,
  recordFailedAttempt,
  signGuideSessionToken,
  verifyGuidePin,
} from "@utils/guideAuth";

export const prerender = false;

function jsonResponse(body: Record<string, unknown>, status = 200, cookie?: string): Response {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store, private",
  });

  if (cookie) {
    headers.set("set-cookie", cookie);
  }

  return new Response(JSON.stringify(body), { status, headers });
}

export const POST: APIRoute = async ({ request }) => {
  if (isRateLimited(request)) {
    return jsonResponse(
      { ok: false, error: "Terlalu banyak percobaan PIN. Tunggu beberapa menit lalu coba lagi." },
      429
    );
  }

  let body: { pin?: unknown } = {};

  try {
    body = (await request.json()) as { pin?: unknown };
  } catch {
    return jsonResponse({ ok: false, error: "Format permintaan tidak valid." }, 400);
  }

  const pin = typeof body.pin === "string" ? body.pin.trim() : "";

  if (!isValidPinFormat(pin)) {
    return jsonResponse({ ok: false, error: "Masukkan 4 digit angka PIN terlebih dahulu." }, 400);
  }

  if (!verifyGuidePin(pin)) {
    recordFailedAttempt(request);
    return jsonResponse(
      {
        ok: false,
        error: "PIN tidak sesuai. Periksa kembali PIN Anda atau hubungi WhatsApp 6285111426625.",
      },
      401
    );
  }

  clearFailedAttempts(request);
  const token = signGuideSessionToken();
  const cookie = buildGuideSessionCookie(request, token);

  return jsonResponse({ ok: true, token }, 200, cookie);
};

export const DELETE: APIRoute = ({ request }) => {
  const cookie = buildGuideSessionCookie(request, "", 0);

  return jsonResponse({ ok: true }, 200, cookie);
};
