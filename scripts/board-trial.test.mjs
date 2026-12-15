import test from "node:test";
import assert from "node:assert/strict";
import {
  BOARD_TRIAL_LIMIT,
  BOARD_TRIAL_WARN,
  boardTrialRemaining,
  countActiveBoardRecords,
  trialFull,
  trialNearLimit,
  trimToBoardTrial,
} from "../src/config/boards.ts";

test("countActiveBoardRecords は複数コレクションの有効な記録だけを数える", () => {
  const projects = [{ id: "p1" }, { id: "p2", deletedAt: 123 }];
  const photos = [{ id: "ph1" }, { id: "ph2", deletedAt: 0 }];
  const logs = [{ id: "l1" }];

  assert.equal(countActiveBoardRecords(projects, photos, logs), 3);
  assert.equal(countActiveBoardRecords(), 0);
});

test("boardTrialRemaining は上限を超えても負の残数を返さない", () => {
  assert.equal(boardTrialRemaining(0), BOARD_TRIAL_LIMIT);
  assert.equal(boardTrialRemaining(BOARD_TRIAL_LIMIT - 1), 1);
  assert.equal(boardTrialRemaining(BOARD_TRIAL_LIMIT), 0);
  assert.equal(boardTrialRemaining(BOARD_TRIAL_LIMIT + 8), 0);
  assert.equal(boardTrialRemaining(-3), BOARD_TRIAL_LIMIT);
});

test("trimToBoardTrial は残数までを順番どおりに受け入れる", () => {
  const rows = ["a", "b", "c", "d"];

  assert.deepEqual(trimToBoardTrial(rows, BOARD_TRIAL_LIMIT - 2), ["a", "b"]);
  assert.deepEqual(trimToBoardTrial(rows, BOARD_TRIAL_LIMIT), []);
  assert.deepEqual(trimToBoardTrial(rows, 0), rows);
});

test("trialFull と trialNearLimit は有効件数の境界で切り替わる", () => {
  assert.equal(trialFull(BOARD_TRIAL_LIMIT - 1), false);
  assert.equal(trialFull(BOARD_TRIAL_LIMIT), true);
  assert.equal(trialNearLimit(BOARD_TRIAL_WARN - 1), false);
  assert.equal(trialNearLimit(BOARD_TRIAL_WARN), true);
});
