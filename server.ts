process.env.HOST ??= "0.0.0.0";
process.env.PORT ??= "3000";

await import("./dist/server/entry.mjs");

export {};
