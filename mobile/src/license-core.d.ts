// Made by Farbod Yekta.
interface Validation { ok: boolean; key: string; code: string | null; scope: "app" | "all" | null; reason: string }
declare const License: { validate(input: string, app: string): Validation; normalize(input: string): string };
export default License;
