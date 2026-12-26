// Made by Farbod Yekta.
import React, { useMemo, useState } from "react";
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { JOINS, joinSql, run, SqlError } from "./src/core";
import type { Dataset, JoinType, Result, Value } from "./src/core";
import { usePro } from "./src/pro";
import data from "./data/datasets.json";

const datasets = data.datasets as unknown as Dataset[];
const FREE_JOINS: JoinType[] = ["inner", "left"];
const show = (v: Value) => (v === null ? "NULL" : typeof v === "number" ? String(Math.round(v * 1e6) / 1e6) : v);

function Chip({ label, on, locked, onPress }: { label: string; on: boolean; locked: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityHint={locked ? "Pro feature" : undefined} onPress={onPress} style={[s.chip, on && s.chipOn]}>
      <Text style={[s.chipText, on && s.chipTextOn]}>{label}{locked ? " \u{1F512}" : ""}</Text>
    </Pressable>
  );
}

/** One result row: the left table's values on one side, the right table's on the other. */
function ResultRow({ result, index }: { result: Result; index: number }) {
  const side = (n: number) => result.columns.map((c, i) => ({ name: c.name, value: result.rows[index][i], source: c.source })).filter((c) => (n === 1 ? c.source === 1 : c.source !== 1));
  const half = (n: number) => {
    const cells = side(n);
    if (!cells.length) return null;
    const empty = result.columns.some((c) => c.source === n) && cells.every((c) => c.value === null);
    return (
      <View style={[s.half, n ? s.right : s.left, empty && s.padded]}>
        {empty ? <Text style={s.null}>NULL (no match)</Text> : cells.map((c, i) => <Text key={i} style={s.cell}><Text style={s.cellName}>{c.name} </Text><Text style={c.value === null ? s.null : s.value}>{show(c.value)}</Text></Text>)}
      </View>
    );
  };
  return <View style={s.result}>{half(0)}{half(1)}</View>;
}

export default function App() {
  const pro = usePro();
  const [dataset, setDataset] = useState(datasets[0]);
  const [type, setType] = useState<JoinType>("left");
  const [sql, setSql] = useState(joinSql(datasets[0], "left"));
  const [custom, setCustom] = useState(false);
  const free = pro.unlocked || (dataset.id === datasets[0].id && FREE_JOINS.includes(type) && !custom);

  const outcome = useMemo<{ result?: Result; error?: string }>(() => {
    try { return { result: run(free ? sql : joinSql(datasets[0], "left"), free ? dataset.tables : datasets[0].tables) }; }
    catch (err) { if (err instanceof SqlError) return { error: err.message }; throw err; }
  }, [sql, dataset, free]);

  const pick = (d: Dataset, t: JoinType) => { setDataset(d); setType(t); setSql(joinSql(d, t)); setCustom(false); };
  const join = JOINS.find((j) => j.id === type)!;
  const { result, error } = outcome;

  return (
    <SafeAreaView style={s.screen}>
      <StatusBar style="light" />
      <View style={s.top}>
        <Text style={s.h1}>SQL Join Studio</Text>
        <Pressable accessibilityRole="button" style={s.proButton} onPress={pro.open}><Text style={s.proText}>{pro.unlocked ? "Pro" : "Unlock Pro"}</Text></Pressable>
      </View>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <View style={s.chips}>
          {JOINS.map((j) => { const locked = !pro.unlocked && !FREE_JOINS.includes(j.id); return <Chip key={j.id} label={j.label} on={!custom && type === j.id} locked={locked} onPress={() => { if (!locked || pro.need(j.label + " join")) pick(dataset, j.id); }} />; })}
        </View>
        <Text style={s.lead}>{custom ? "Your own query on this dataset." : "Keeps " + join.keeps + "."}</Text>

        <TextInput accessibilityLabel="SQL query" style={s.sql} multiline value={sql} editable={pro.unlocked} onChangeText={(v) => { setSql(v); setCustom(true); }} autoCapitalize="none" autoCorrect={false} spellCheck={false} />
        {!pro.unlocked && <Pressable accessibilityRole="button" onPress={() => pro.need("Writing your own SQL")}><Text style={s.link}>Edit this query with Pro</Text></Pressable>}

        {error ? <Text style={s.error}>{error}</Text> : null}
        {result ? (
          <>
            <Text style={s.h2}>{result.rows.length} {result.rows.length === 1 ? "row" : "rows"}</Text>
            <View style={s.heads}>{result.sources.slice(0, 2).map((x, i) => <Text key={i} style={[s.head, { color: i ? "#b3286f" : "#00776f" }]}>{x.table}</Text>)}</View>
            {result.rows.slice(0, 100).map((_, i) => <ResultRow key={i} result={result} index={i} />)}
          </>
        ) : null}

        <Text style={s.h2}>Dataset</Text>
        <View style={s.chips}>
          {datasets.map((d, i) => { const locked = !pro.unlocked && i > 0; return <Chip key={d.id} label={d.name} on={dataset.id === d.id} locked={locked} onPress={() => { if (!locked || pro.need("The " + d.name + " dataset")) pick(d, type); }} />; })}
        </View>
        {pro.unlocked && dataset.queries.map((q) => <Pressable key={q.label} accessibilityRole="button" onPress={() => { setSql(q.sql); setCustom(true); }}><Text style={s.link}>{q.label}</Text></Pressable>)}
      </ScrollView>
      {pro.sheet}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f3f4fa" },
  top: { backgroundColor: "#211d3f", paddingHorizontal: 16, paddingTop: 28, paddingBottom: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  h1: { color: "#fff", fontSize: 22, fontWeight: "800" },
  proButton: { minHeight: 40, justifyContent: "center", paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: "#fff" },
  proText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  content: { padding: 16, paddingBottom: 48 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: 6, borderWidth: 1, borderColor: "#8d8aa6", backgroundColor: "#fff" },
  chipOn: { backgroundColor: "#211d3f", borderColor: "#211d3f" },
  chipText: { fontSize: 15, fontWeight: "700", color: "#211d3f" },
  chipTextOn: { color: "#fff" },
  lead: { fontSize: 18, lineHeight: 25, color: "#211d3f", marginVertical: 14 },
  sql: { fontFamily: "monospace", fontSize: 15, lineHeight: 22, minHeight: 142, backgroundColor: "#fff", color: "#211d3f", borderWidth: 1, borderColor: "#8d8aa6", borderRadius: 6, padding: 12, textAlignVertical: "top" },
  link: { color: "#4a3fb8", fontSize: 16, fontWeight: "700", paddingVertical: 11 },
  error: { color: "#a3261c", fontSize: 16, fontWeight: "600", marginTop: 12 },
  h2: { fontSize: 20, fontWeight: "800", color: "#211d3f", marginTop: 20, marginBottom: 8 },
  heads: { flexDirection: "row", gap: 6, marginBottom: 6 },
  head: { flex: 1, fontSize: 16, fontWeight: "800" },
  result: { flexDirection: "row", gap: 6, marginBottom: 6 },
  half: { flex: 1, padding: 10, borderRadius: 4 },
  left: { backgroundColor: "#dcf1ee" },
  right: { backgroundColor: "#fbe3ee" },
  padded: { backgroundColor: "#fff0c4", justifyContent: "center" },
  cell: { fontSize: 15, lineHeight: 21, color: "#211d3f" },
  cellName: { color: "#5d5a75" },
  value: { fontWeight: "700" },
  null: { color: "#7a5600", fontStyle: "italic", fontSize: 15 },
});
