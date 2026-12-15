import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBackupName,
  detectPushConflict,
  parseBackupNameTimestamp,
  parsePropfindEntries,
  selectEntriesToPrune,
  sortSyncEntries,
  summarizeSyncEntries,
} from "../src/lib/syncWebdavCore.ts";

const PREFIX = "gyoshu-ai-backup-";
const SUFFIX = ".enc.json";

test("WebDAV: PROPFIND のサイズと更新日時を名前空間に依存せず解析する", () => {
  const xml = `<?xml version="1.0"?>
    <d:multistatus xmlns:d="DAV:">
      <d:response>
        <d:href>/remote.php/dav/files/user/</d:href>
        <d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat>
      </d:response>
      <d:response>
        <d:href>/remote.php/dav/files/user/gyoshu-ai-backup-2026-10-19-12-34-56-123Z.enc.json</d:href>
        <d:propstat><d:prop>
          <d:getcontentlength>1204</d:getcontentlength>
          <d:getlastmodified>Sun, 19 Oct 2026 12:34:56 GMT</d:getlastmodified>
        </d:prop></d:propstat>
      </d:response>
      <D:response>
        <D:href>/remote.php/dav/files/user/other.json</D:href>
        <D:propstat><D:prop><D:getcontentlength>9</D:getcontentlength></D:prop></D:propstat>
      </D:response>
    </d:multistatus>`;
  assert.deepEqual(parsePropfindEntries(xml, PREFIX, SUFFIX), [{
    name: "gyoshu-ai-backup-2026-10-19-12-34-56-123Z.enc.json",
    size: 1204,
    lastModified: "2026-10-19T12:34:56.000Z",
  }]);
});

test("WebDAV: 新しい順に並べ、合計サイズを返す", () => {
  const entries = sortSyncEntries([
    { name: `${PREFIX}2026-10-18-09-00-00-000Z${SUFFIX}`, size: 10, lastModified: null },
    { name: `${PREFIX}2026-10-19-09-00-00-000Z${SUFFIX}`, size: 20, lastModified: null },
  ], PREFIX, SUFFIX);
  assert.equal(entries[0].size, 20);
  assert.deepEqual(summarizeSyncEntries(entries), {
    count: 2,
    totalSize: 30,
    latest: entries[0],
  });
});

test("WebDAV: 初回端末と既知バックアップ以降の変更を競合として検出する", () => {
  const latest = { name: `${PREFIX}2026-10-19-09-00-00-000Z${SUFFIX}`, size: 20, lastModified: null };
  assert.equal(detectPushConflict([latest], null, PREFIX, SUFFIX)?.reason, "unseen-remote");
  assert.equal(
    detectPushConflict([latest], `${PREFIX}2026-10-18-09-00-00-000Z${SUFFIX}`, PREFIX, SUFFIX)?.reason,
    "remote-changed",
  );
  assert.equal(detectPushConflict([latest], latest.name, PREFIX, SUFFIX), null);
  assert.equal(detectPushConflict([], null, PREFIX, SUFFIX), null);
});

test("WebDAV: 保持件数を超えた古いバックアップだけを削除対象にする", () => {
  const entries = Array.from({ length: 9 }, (_, index) => ({
    name: `${PREFIX}2026-10-${String(index + 10).padStart(2, "0")}-00-00-00-000Z${SUFFIX}`,
    size: index,
    lastModified: null,
  }));
  const prune = selectEntriesToPrune(entries, 7, PREFIX, SUFFIX);
  assert.equal(prune.length, 2);
  assert.equal(prune[0].size, 1);
  assert.equal(prune[1].size, 0);
});

test("WebDAV: ミリ秒付きの新しい名前形式を往復解析できる", () => {
  const now = new Date("2026-10-19T12:34:56.789Z");
  const name = buildBackupName(now, PREFIX, SUFFIX);
  assert.equal(name, `${PREFIX}2026-10-19-12-34-56-789Z${SUFFIX}`);
  assert.equal(parseBackupNameTimestamp(name, PREFIX, SUFFIX), now.getTime());
});
