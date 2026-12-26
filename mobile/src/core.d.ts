// Made by Farbod Yekta.
export type Value = string | number | null;
export type Row = Record<string, Value>;
export type JoinType = "inner" | "left" | "right" | "full" | "leftonly" | "rightonly";
export interface Dataset { id: string; name: string; left: string; right: string; leftKey: string; rightKey: string; tables: Record<string, Row[]>; queries: { label: string; sql: string }[] }
export interface Result { columns: { name: string; source: number | null }[]; rows: Value[][]; from: number[][]; joined: (number | null)[][]; sources: { table: string; alias: string; join: string | null }[]; grouped: boolean }
export class SqlError extends Error { pos: number | null }
export const JOINS: { id: JoinType; label: string; keyword: string; keeps: string }[];
export function run(sql: string, tables: Record<string, Row[]>): Result;
export function joinSql(dataset: Dataset, type: JoinType): string;
