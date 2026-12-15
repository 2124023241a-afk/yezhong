import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  ACCURACY_FIELDS,
  fieldMatch,
  normalize,
  textSimilarity,
} from "./ocr-metrics.mjs";

// Held-out validation for two OCR ideas that are easy to overfit on the
// 123-document real-receipt set:
//   1. Correcting extracted item names with a dictionary built only from the
//      training split.
//   2. Applying contrast preprocessing only to documents whose image-quality
//      metrics select them on the training split.
//
// The preprocessing arm is compared against two references:
//   baseline  … no contrast stretch at all
//   gatedOn   … what the app ships today (VITE_OCR_PREPROCESS=on). Its internal
//               2%/98% band check makes it a no-op on this sample set, which is
//               exactly why a forced arm is needed to test the transform.
//   forcedOn  … unconditional 2%/98% stretch (VITE_OCR_PREPROCESS=force).
//
// The split is deterministic and label-blind. Thresholds and dictionary
// entries never use held-out labels. The held-out split is reported as-is.
//
// Required local files:
//   samples/ocr/real-doc/labels.json
//   samples/ocr/real-doc/report.json                 (preprocess OFF)
//   samples/ocr/real-doc/report-preprocess.json      (VITE_OCR_PREPROCESS=on)
//   samples/ocr/real-doc/report-preprocess-force.json (VITE_OCR_PREPROCESS=force)
//
// Run:
//   npm run ocr:holdout

const ROOT = resolve(import.meta.dirname, "..");
const SAMPLES_DIR = resolve(ROOT, process.env.OCR_ACC_SAMPLES || "samples/ocr/real-doc");
const LABELS_PATH = resolve(SAMPLES_DIR, process.env.OCR_HOLDOUT_LABELS || "labels.json");
const BASELINE_REPORT_PATH = resolve(
  SAMPLES_DIR,
  process.env.OCR_HOLDOUT_BASELINE || "report.json"
);
const PREPROCESS_REPORT_PATH = resolve(
  SAMPLES_DIR,
  process.env.OCR_HOLDOUT_PREPROCESS || "report-preprocess.json"
);
const PREPROCESS_FORCE_REPORT_PATH = resolve(
  SAMPLES_DIR,
  process.env.OCR_HOLDOUT_PREPROCESS_FORCE || "report-preprocess-force.json"
);
const OUTPUT_PATH = resolve(
  SAMPLES_DIR,
  process.env.OCR_HOLDOUT_OUTPUT || "holdout-validation.json"
);
const SPLIT_SEED = process.env.OCR_HOLDOUT_SEED || "ocr-holdout-v1";
const TRAIN_RATIO = Math.min(0.9, Math.max(0.5, Number(process.env.OCR_HOLDOUT_RATIO || 0.7)));

const PRODUCT_PUNCTUATION = /[\s\u3000・･:：,，、.。!?！？'"“”‘’「」『』()（）[\]【】<>＜＞]/g;
const PRODUCT_LONG_VOWEL = /[ー－―‐‑]/g;

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function hashBucket(value, seed) {
  const digest = createHash("sha256").update(`${seed}:${value}`).digest();
  return digest.readUInt32BE(0) / 0x1_0000_0000;
}

/**
 * Deterministic, label-blind split.
 *
 * `identityOf` groups files that must stay on the same side of the split. The
 * real-receipt set contains byte-identical duplicate photos (123 labelled
 * files, 81 unique images), so splitting by file name alone would let the same
 * image appear in both partitions. Passing a content hash keeps each duplicate
 * group intact.
 *
 * `stratumOf` optionally balances the split on a label-blind property of the
 * group (here: whether it carries an itemName label at all). It stratifies
 * coverage, never the answers.
 */
export function assignHoldoutSplit(
  files,
  ratio = 0.7,
  seed = SPLIT_SEED,
  identityOf = (file) => file,
  { stratumOf } = {}
) {
  if (!(ratio > 0 && ratio < 1)) throw new Error("split ratio must be between 0 and 1");
  const groups = new Map();
  for (const file of [...files].sort()) {
    const key = identityOf(file) || file;
    const group = groups.get(key);
    if (group) group.files.push(file);
    else groups.set(key, { key, files: [file] });
  }
  const strata = new Map();
  for (const group of groups.values()) {
    const stratum = stratumOf ? stratumOf(group.files) : "";
    const list = strata.get(stratum);
    if (list) list.push(group);
    else strata.set(stratum, [group]);
  }
  const train = [];
  const holdout = [];
  for (const [stratum, list] of strata) {
    for (const group of list) {
      const bucket = hashBucket(group.key, `${seed}:${stratum}`);
      (bucket < ratio ? train : holdout).push(...group.files);
    }
  }
  train.sort();
  holdout.sort();
  return { train, holdout, identityGroups: groups.size };
}

/**
 * Product names are compared with punctuation, spacing and long-vowel marks
 * removed. This intentionally stays smaller than a morphological dictionary:
 * the point is to test a lightweight correction layer, not tune Japanese NLP
 * resources on 26 labelled rows.
 */
export function normalizeProductName(value) {
  return normalize(value)
    .toUpperCase()
    .replace(PRODUCT_PUNCTUATION, "")
    .replace(PRODUCT_LONG_VOWEL, "");
}

function bigrams(value) {
  const chars = [...value];
  if (chars.length < 2) return chars.length ? [chars[0]] : [];
  const out = [];
  for (let i = 0; i < chars.length - 1; i++) out.push(chars[i] + chars[i + 1]);
  return out;
}

function diceCoefficient(left, right) {
  const a = bigrams(left);
  const b = bigrams(right);
  if (!a.length || !b.length) return 0;
  const counts = new Map();
  for (const gram of a) counts.set(gram, (counts.get(gram) || 0) + 1);
  let overlap = 0;
  for (const gram of b) {
    const count = counts.get(gram) || 0;
    if (count > 0) {
      overlap++;
      counts.set(gram, count - 1);
    }
  }
  return (2 * overlap) / (a.length + b.length);
}

export function productSimilarity(left, right) {
  const a = normalizeProductName(left);
  const b = normalizeProductName(right);
  if (!a || !b) return 0;
  if (a === b) return 1;
  return 0.65 * textSimilarity(a, b) + 0.35 * diceCoefficient(a, b);
}

export function buildProductDictionary(labels, files) {
  const entries = new Map();
  for (const file of files) {
    const value = labels[file]?.itemName;
    const normalized = normalizeProductName(value);
    if (!value || !normalized) continue;
    if (!entries.has(normalized)) entries.set(normalized, { value, normalized });
  }
  return [...entries.values()];
}

export function matchProductDictionary(candidate, entries, { threshold = 0.86, margin = 0.06 } = {}) {
  const normalized = normalizeProductName(candidate);
  if (!normalized) return null;
  const ranked = entries
    .map((entry) => ({ entry, score: productSimilarity(normalized, entry.normalized) }))
    .sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (!best || best.score < threshold) return null;
  const second = ranked[1];
  if (second && best.score - second.score < margin) return null;
  return { ...best, secondScore: second?.score ?? 0 };
}

function itemNameVerdict(expected, actual) {
  return fieldMatch("itemName", expected, actual);
}

function isCorrect(verdict) {
  return verdict === "hit" || verdict === "close";
}

function fieldScore(expected, actual) {
  let correct = 0;
  let judged = 0;
  const counts = {};
  for (const field of ACCURACY_FIELDS) {
    const verdict = fieldMatch(field, expected?.[field], actual?.[field]);
    counts[field] = verdict;
    if (verdict === "hit" || verdict === "close") correct++;
    if (verdict === "hit" || verdict === "close" || verdict === "miss") judged++;
  }
  return { correct, judged, counts };
}

function rateText(correct, judged) {
  return `${correct}/${judged} = ${judged ? Math.round((correct / judged) * 100) : 0}%`;
}

function buildDocuments(labels, baselineReport, gatedReport, forcedReport) {
  const baseline = new Map(baselineReport.perDocument.map((row) => [row.file, row]));
  const gated = new Map(gatedReport.perDocument.map((row) => [row.file, row]));
  const forced = new Map(forcedReport.perDocument.map((row) => [row.file, row]));
  const docs = [];
  for (const file of Object.keys(labels).sort()) {
    const base = baseline.get(file);
    const pre = forced.get(file);
    const gate = gated.get(file);
    if (!base?.actual || !pre?.actual) continue;
    const expected = labels[file];
    const baseScore = fieldScore(expected, base.actual);
    const preScore = fieldScore(expected, pre.actual);
    const gatedScore = gate?.actual ? fieldScore(expected, gate.actual) : baseScore;
    docs.push({
      file,
      expected,
      base,
      pre,
      gate,
      baseScore,
      preScore,
      gatedScore,
      quality: base.quality || pre.quality || {},
    });
  }
  return docs;
}

function summarizeScores(rows, selectScore) {
  let correct = 0;
  let judged = 0;
  for (const row of rows) {
    const score = selectScore(row);
    correct += score.correct;
    judged += score.judged;
  }
  return {
    documents: rows.length,
    correct,
    judged,
    accuracy: judged ? Number(((correct / judged) * 100).toFixed(1)) : 0,
  };
}

function evaluateDictionaryPolicy(rows, entries, policy) {
  const changes = [];
  let baselineCorrect = 0;
  let correctedCorrect = 0;
  for (const row of rows) {
    const expected = row.expected.itemName || "";
    const before = itemNameVerdict(expected, row.actual);
    let after = before;
    let match = null;
    if (row.actual && expected) {
      match = matchProductDictionary(row.actual, entries, policy);
      if (match && normalizeProductName(match.entry.value) !== normalizeProductName(row.actual)) {
        after = itemNameVerdict(expected, match.entry.value);
      }
    }
    if (isCorrect(before)) baselineCorrect++;
    if (isCorrect(after)) correctedCorrect++;
    if (after !== before || match) {
      changes.push({
        file: row.file,
        expected,
        baseline: row.actual,
        corrected: match?.entry.value || row.actual,
        baselineVerdict: before,
        correctedVerdict: after,
        score: match?.score ?? null,
        secondScore: match?.secondScore ?? null,
      });
    }
  }
  return {
    baselineCorrect,
    correctedCorrect,
    recovered: correctedCorrect - baselineCorrect,
    changes,
  };
}

function tuneProductPolicy(rows, entries) {
  const thresholds = [0.78, 0.82, 0.86, 0.9, 0.94];
  const margins = [0, 0.03, 0.06, 0.1];
  const candidates = [];
  for (const threshold of thresholds) {
    for (const margin of margins) {
      const policy = { threshold, margin };
      const result = evaluateDictionaryPolicy(rows, entries, policy);
      const harmful = result.changes.filter(
        (row) => isCorrect(row.baselineVerdict) && !isCorrect(row.correctedVerdict)
      ).length;
      const recovered = result.changes.filter(
        (row) => !isCorrect(row.baselineVerdict) && isCorrect(row.correctedVerdict)
      ).length;
      candidates.push({
        ...policy,
        net: recovered - harmful,
        recovered,
        harmful,
        changes: result.changes.length,
      });
    }
  }
  candidates.sort(
    (a, b) =>
      b.net - a.net ||
      a.changes - b.changes ||
      b.threshold - a.threshold ||
      b.margin - a.margin
  );
  const best = candidates[0];
  return {
    enabled: best.net > 0,
    policy: best.net > 0 ? { threshold: best.threshold, margin: best.margin } : null,
    candidates,
  };
}

function qualityValue(document, metric) {
  const value = document.quality?.[metric];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function makeQualityRule(id, label, metric, threshold, comparator = "lt") {
  return {
    id,
    label,
    select(document) {
      const value = qualityValue(document, metric);
      if (value === null) return false;
      return comparator === "lt" ? value < threshold : value > threshold;
    },
  };
}

function qualityRules() {
  const rules = [
    { id: "never", label: "常に前処理なし", select: () => false },
    { id: "always", label: "常に前処理あり", select: () => true },
    { id: "dark", label: "dark=true", select: (document) => document.quality?.dark === true },
    { id: "bright", label: "bright=true", select: (document) => document.quality?.bright === true },
    {
      id: "lowDetail",
      label: "lowDetail=true",
      select: (document) => document.quality?.lowDetail === true,
    },
    {
      id: "darkOrLowDetail",
      label: "dark=true または lowDetail=true",
      select: (document) => document.quality?.dark === true || document.quality?.lowDetail === true,
    },
  ];
  for (const threshold of [60, 70, 80, 90, 100, 110, 120]) {
    rules.push(
      makeQualityRule(`luminance<${threshold}`, `meanLuminance < ${threshold}`, "meanLuminance", threshold)
    );
  }
  for (const threshold of [20, 30, 40, 50, 60, 80, 100, 120]) {
    rules.push(
      makeQualityRule(
        `contrast<${threshold}`,
        `contrast2to98 < ${threshold}`,
        "contrast2to98",
        threshold
      )
    );
  }
  for (const threshold of [0.6, 0.8, 1, 1.2, 1.5, 2, 3]) {
    rules.push(
      makeQualityRule(`edge<${threshold}`, `edgeStrength < ${threshold}`, "edgeStrength", threshold)
    );
  }
  return rules;
}

function evaluateQualityRule(rows, rule) {
  let selected = 0;
  let correct = 0;
  let judged = 0;
  const choices = [];
  for (const row of rows) {
    const usePreprocess = rule.select(row);
    const score = usePreprocess ? row.preScore : row.baseScore;
    if (usePreprocess) selected++;
    correct += score.correct;
    judged += score.judged;
    choices.push({
      file: row.file,
      usePreprocess,
      baselineCorrect: row.baseScore.correct,
      preprocessCorrect: row.preScore.correct,
      selectedCorrect: score.correct,
      selectedJudged: score.judged,
    });
  }
  return {
    id: rule.id,
    label: rule.label,
    selected,
    documents: rows.length,
    correct,
    judged,
    accuracy: judged ? Number(((correct / judged) * 100).toFixed(1)) : 0,
    choices,
  };
}

export function chooseConditionalPreprocessRule(trainRows) {
  const rules = qualityRules();
  const order = new Map(rules.map((rule, index) => [rule.id, index]));
  const candidates = rules.map((rule) => evaluateQualityRule(trainRows, rule));
  candidates.sort(
    (a, b) =>
      b.correct - a.correct ||
      a.selected - b.selected ||
      (order.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
        (order.get(b.id) ?? Number.MAX_SAFE_INTEGER)
  );
  const best = candidates[0];
  return {
    rule: best.id,
    label: best.label,
    candidates,
  };
}

function compareConditional(rows, selectedRule) {
  const selected = evaluateQualityRule(rows, selectedRule);
  const always = evaluateQualityRule(rows, qualityRules()[1]);
  const oracleCorrect = rows.reduce(
    (sum, row) => sum + Math.max(row.baseScore.correct, row.preScore.correct),
    0
  );
  const oracleJudged = rows.reduce(
    (sum, row) => sum + (row.preScore.correct > row.baseScore.correct ? row.preScore.judged : row.baseScore.judged),
    0
  );
  return {
    documents: rows.length,
    baseline: summarizeScores(rows, (row) => row.baseScore),
    gatedOn: summarizeScores(rows, (row) => row.gatedScore),
    forcedOn: summarizeScores(rows, (row) => row.preScore),
    selected: {
      rule: selected.id,
      label: selected.label,
      selectedDocuments: selected.selected,
      correct: selected.correct,
      judged: selected.judged,
      accuracy: selected.accuracy,
    },
    oracleUpperBound: {
      correct: oracleCorrect,
      judged: oracleJudged,
      accuracy: oracleJudged ? Number(((oracleCorrect / oracleJudged) * 100).toFixed(1)) : 0,
    },
    baselineVsPreprocessDocuments: {
      preprocessBetter: rows.filter((row) => row.preScore.correct > row.baseScore.correct).length,
      equal: rows.filter((row) => row.preScore.correct === row.baseScore.correct).length,
      baselineBetter: rows.filter((row) => row.preScore.correct < row.baseScore.correct).length,
      anyFieldVerdictChanged: rows.filter(
        (row) => JSON.stringify(row.baseScore.counts) !== JSON.stringify(row.preScore.counts)
      ).length,
    },
    gatedEqualsBaseline: rows.every(
      (row) =>
        row.gatedScore.correct === row.baseScore.correct &&
        row.gatedScore.judged === row.baseScore.judged
    ),
    selectedDocuments: selected.choices.filter((choice) => choice.usePreprocess),
    baselineLabel: always.label,
  };
}

function dictionaryCoverage(labels, holdoutFiles, entries) {
  const vocabulary = new Set(entries.map((entry) => entry.normalized));
  const labelled = holdoutFiles.filter((file) => labels[file]?.itemName);
  const covered = labelled.filter((file) =>
    vocabulary.has(normalizeProductName(labels[file].itemName))
  );
  return {
    labelled: labelled.length,
    covered: covered.length,
    files: covered,
  };
}

function crossSplitDuplicates(split, identityOf) {
  const trainIdentities = new Set(split.train.map((file) => identityOf(file) || file));
  return split.holdout.filter((file) => trainIdentities.has(identityOf(file) || file)).length;
}

/**
 * Content-hash identity for the sample images. Files that cannot be read fall
 * back to their own name, which only means they cannot hide a duplicate.
 */
function contentIdentityMap(files) {
  const identities = new Map();
  for (const file of files) {
    try {
      identities.set(
        file,
        createHash("sha256").update(readFileSync(join(SAMPLES_DIR, file))).digest("hex")
      );
    } catch {
      identities.set(file, file);
    }
  }
  return (file) => identities.get(file) || file;
}

function printSummary(report) {
  const dictionary = report.productDictionary;
  console.log("\n=== Hold-out split ===");
  console.log(
    `documents: train ${report.split.trainDocuments}, holdout ${report.split.holdoutDocuments}`
  );
  console.log(
    `identity groups: ${report.split.identityGroups} (duplicates merged ${report.split.duplicateDocumentsMerged}), cross-split duplicates: ${report.split.crossSplitDuplicateDocuments}`
  );
  console.log(
    `itemName labels: train ${report.split.trainItemNameLabels}, holdout ${report.split.holdoutItemNameLabels}`
  );
  console.log("\n=== Product dictionary ===");
  console.log(`training entries: ${dictionary.trainingEntries}`);
  console.log(
    `holdout coverage: ${dictionary.holdoutCoverage.covered}/${dictionary.holdoutCoverage.labelled} labelled documents`
  );
  console.log(
    `train-tuned policy: ${dictionary.policy.enabled ? `threshold=${dictionary.policy.threshold}, margin=${dictionary.policy.margin}` : "disabled (no net training gain)"}`
  );
  console.log(
    `holdout itemName: baseline ${rateText(dictionary.holdout.baselineCorrect, dictionary.holdout.judged)}, corrected ${rateText(dictionary.holdout.correctedCorrect, dictionary.holdout.judged)}`
  );
  console.log(
    `holdout changes: recovered=${dictionary.holdout.recovered}, harmful=${dictionary.holdout.harmful}, total=${dictionary.holdout.changes}`
  );

  const conditional = report.conditionalPreprocess;
  console.log("\n=== Conditional preprocessing ===");
  console.log(`selected rule: ${conditional.selectedRule.label}`);
  console.log(
    `shipped gate (${conditional.shippedGate.mode}): OCR text identical to baseline on ${conditional.shippedGate.textIdenticalToBaseline}/${conditional.shippedGate.documents} documents`
  );
  console.log(`holdout gated arm identical to baseline: ${conditional.holdout.gatedEqualsBaseline}`);
  console.log(
    `train: baseline ${rateText(conditional.train.baseline.correct, conditional.train.baseline.judged)}, forced ${rateText(conditional.train.forcedOn.correct, conditional.train.forcedOn.judged)}, selected ${rateText(conditional.train.selected.correct, conditional.train.selected.judged)}`
  );
  console.log(
    `holdout: baseline ${rateText(conditional.holdout.baseline.correct, conditional.holdout.baseline.judged)}, forced ${rateText(conditional.holdout.forcedOn.correct, conditional.holdout.forcedOn.judged)}, selected ${rateText(conditional.holdout.selected.correct, conditional.holdout.selected.judged)}`
  );
  console.log(
    `holdout document outcomes (forced): better=${conditional.holdout.baselineVsPreprocessDocuments.preprocessBetter}, equal=${conditional.holdout.baselineVsPreprocessDocuments.equal}, baseline better=${conditional.holdout.baselineVsPreprocessDocuments.baselineBetter}`
  );
  console.log(
    `holdout documents with any field verdict change (forced): ${conditional.holdout.baselineVsPreprocessDocuments.anyFieldVerdictChanged}`
  );
  console.log(
    `holdout oracle bound: ${rateText(conditional.holdout.oracleUpperBound.correct, conditional.holdout.oracleUpperBound.judged)}`
  );
  console.log(`Report written to ${OUTPUT_PATH}`);
}

export function buildHoldoutReport(
  labels,
  baselineReport,
  gatedReport,
  forcedReport,
  { identityOf = (file) => file } = {}
) {
  const files = Object.keys(labels).filter((file) => labels[file] && Object.keys(labels[file]).length);
  const split = assignHoldoutSplit(files, TRAIN_RATIO, SPLIT_SEED, identityOf, {
    // Balance label coverage only; the answers never influence the split.
    stratumOf: (groupFiles) =>
      groupFiles.some((file) => labels[file]?.itemName) ? "labelled" : "unlabelled",
  });
  const trainSet = new Set(split.train);
  const holdoutSet = new Set(split.holdout);
  const documents = buildDocuments(labels, baselineReport, gatedReport, forcedReport);
  const trainDocs = documents.filter((document) => trainSet.has(document.file));
  const holdoutDocs = documents.filter((document) => holdoutSet.has(document.file));
  if (!trainDocs.length || !holdoutDocs.length) {
    throw new Error("split produced an empty train or holdout partition");
  }

  const entries = buildProductDictionary(labels, split.train);
  const dictionaryRows = (rows) =>
    rows
      .filter((row) => row.expected.itemName)
      .map((row) => ({
        file: row.file,
        expected: row.expected,
        actual: row.base.actual?.itemName || "",
      }));
  const trainDictionaryRows = dictionaryRows(trainDocs);
  const holdoutDictionaryRows = dictionaryRows(holdoutDocs);
  const tuned = tuneProductPolicy(trainDictionaryRows, entries);
  const policy = tuned.policy || { threshold: Number.POSITIVE_INFINITY, margin: 1 };
  const trainDictionary = evaluateDictionaryPolicy(trainDictionaryRows, entries, policy);
  const holdoutDictionary = evaluateDictionaryPolicy(holdoutDictionaryRows, entries, policy);
  const harmful = holdoutDictionary.changes.filter(
    (row) => isCorrect(row.baselineVerdict) && !isCorrect(row.correctedVerdict)
  ).length;
  const recovered = holdoutDictionary.changes.filter(
    (row) => !isCorrect(row.baselineVerdict) && isCorrect(row.correctedVerdict)
  ).length;
  const selectedConditional = chooseConditionalPreprocessRule(trainDocs);
  const selectedRule = qualityRules().find((rule) => rule.id === selectedConditional.rule);
  const trainConditional = compareConditional(trainDocs, selectedRule);
  const holdoutConditional = compareConditional(holdoutDocs, selectedRule);

  return {
    generatedAt: new Date().toISOString(),
    protocol: {
      split: "sha256(file + seed), label-blind",
      splitSeed: SPLIT_SEED,
      trainRatio: TRAIN_RATIO,
      splitUnit:
        "content hash: byte-identical duplicate photos stay on the same side of the split",
      dictionary: "training-split itemName labels only",
      dictionaryTuning: "threshold/margin selected on training split only",
      preprocessingTuning:
        "image-quality rule selected on the training split against the forced 2%/98% stretch",
      forcedArm:
        "VITE_OCR_PREPROCESS=force applies the stretch unconditionally; the shipped 'on' band check never fires on this sample set",
      heldoutUsage:
        "reported once with the frozen dictionary policy and the frozen preprocessing rule; no held-out threshold sweep",
    },
    split: {
      trainDocuments: split.train.length,
      holdoutDocuments: split.holdout.length,
      identityGroups: split.identityGroups,
      duplicateDocumentsMerged: split.train.length + split.holdout.length - split.identityGroups,
      crossSplitDuplicateDocuments: crossSplitDuplicates(split, identityOf),
      trainItemNameLabels: split.train.filter((file) => labels[file]?.itemName).length,
      holdoutItemNameLabels: split.holdout.filter((file) => labels[file]?.itemName).length,
      trainFiles: split.train,
      holdoutFiles: split.holdout,
    },
    productDictionary: {
      trainingEntries: entries.length,
      holdoutCoverage: dictionaryCoverage(labels, split.holdout, entries),
      policy: {
        enabled: tuned.enabled,
        threshold: tuned.policy?.threshold ?? null,
        margin: tuned.policy?.margin ?? null,
      },
      trainingCandidates: tuned.candidates,
      train: {
        labelledDocuments: trainDictionaryRows.length,
        baselineCorrect: trainDictionary.baselineCorrect,
        correctedCorrect: trainDictionary.correctedCorrect,
        gained: trainDictionary.correctedCorrect - trainDictionary.baselineCorrect,
        changes: trainDictionary.changes.length,
      },
      holdout: {
        labelledDocuments: holdoutDictionaryRows.length,
        judged: holdoutDictionaryRows.length,
        baselineCorrect: holdoutDictionary.baselineCorrect,
        correctedCorrect: holdoutDictionary.correctedCorrect,
        recovered,
        harmful,
        changes: holdoutDictionary.changes.length,
        rows: holdoutDictionary.changes,
      },
      conclusion: tuned.enabled
        ? recovered > harmful
          ? "retain for further validation"
          : "do not integrate on current evidence"
        : "do not integrate: no net gain on the training split",
    },
    conditionalPreprocess: {
      selectedRule: {
        id: selectedConditional.rule,
        label: selectedConditional.label,
      },
      shippedGate: {
        mode: "VITE_OCR_PREPROCESS=on",
        documents: documents.length,
        textIdenticalToBaseline: documents.filter(
          (document) => document.base.ocrText === document.gate?.ocrText
        ).length,
        fieldIdenticalToBaseline: documents.filter(
          (document) => document.gatedScore.correct === document.baseScore.correct
        ).length,
      },
      trainingCandidates: selectedConditional.candidates.slice(0, 12),
      train: trainConditional,
      holdout: holdoutConditional,
      conclusion:
        holdoutConditional.selected.correct > holdoutConditional.baseline.correct &&
        holdoutConditional.selected.correct > holdoutConditional.forcedOn.correct
          ? "candidate improvement on held-out data; validate on a larger independent set"
          : "do not enable by default on current evidence",
    },
  };
}

async function main() {
  for (const [path, label] of [
    [LABELS_PATH, "labels"],
    [BASELINE_REPORT_PATH, "baseline report"],
    [PREPROCESS_REPORT_PATH, "gated preprocess report"],
    [PREPROCESS_FORCE_REPORT_PATH, "forced preprocess report"],
  ]) {
    if (!existsSync(path)) {
      console.error(`${label} not found: ${path}`);
      console.error(
        "Run the baseline, VITE_OCR_PREPROCESS=on and VITE_OCR_PREPROCESS=force evaluations first."
      );
      process.exit(1);
    }
  }
  const labels = readJson(LABELS_PATH);
  const baseline = readJson(BASELINE_REPORT_PATH);
  const gated = readJson(PREPROCESS_REPORT_PATH);
  const forced = readJson(PREPROCESS_FORCE_REPORT_PATH);
  const identityOf = contentIdentityMap(Object.keys(labels));
  const report = buildHoldoutReport(labels, baseline, gated, forced, { identityOf });
  mkdirSync(dirname(OUTPUT_PATH), { recursive: true });
  writeFileSync(OUTPUT_PATH, JSON.stringify(report, null, 2), "utf8");
  printSummary(report);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
