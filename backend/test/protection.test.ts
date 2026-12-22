/**
 * Un disque protégé doit être refusé, à l'analyse comme au rip, et rien ne
 * doit être copié. Aucun vrai lecteur : le « disque » est un petit fichier
 * fabriqué ici, et HandBrakeCLI, udevadm, eject et perl sont remplacés par de
 * faux programmes qui notent leurs appels. Le serveur, lui, est le vrai.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { classifySector, samplePositions } from "../src/services/discProtection.js";

const BACKEND = fileURLToPath(new URL("..", import.meta.url));
const MESSAGE = /^Disque protégé : AutoRip ne copie que les disques sans protection/;
const SECTORS = 6000;

let root: string;
const servers: ChildProcess[] = [];

/** Un bloc vidéo de DVD ; `scrambled` lève les bits « brouillé » de son en-tête. */
function pack(scrambled: boolean, stuffing = 0): Buffer {
  const s = Buffer.alloc(2048, 0x55);
  s.set([0, 0, 1, 0xba, 0x44, 0, 4, 0, 4, 1, 1, 0x89, 0xc3, 0xf8 | stuffing]);
  s.set([0, 0, 1, 0xe0, 7, 0xec, scrambled ? 0xb0 : 0x80, 0, 0], 14 + stuffing);
  return s;
}

/** Disque de 12 Mo : un début sans vidéo, puis des blocs brouillés à partir de `scrambledFrom`. */
function image(scrambledFrom = Infinity): Buffer {
  return Buffer.concat(Array.from({ length: SECTORS }, (_, i) => (i < 300 ? Buffer.alloc(2048) : pack(i >= scrambledFrom))));
}

before(() => {
  root = mkdtempSync(path.join(tmpdir(), "autorip-test-"));
  execFileSync("npx", ["prisma", "db", "push", "--skip-generate"], {
    cwd: BACKEND,
    env: { ...process.env, DATABASE_URL: `file:${root}/vide.db` },
    stdio: "pipe",
  });
});

after(() => {
  for (const s of servers) s.kill();
  rmSync(root, { recursive: true, force: true });
});

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const attempt = (left: number) => {
      const port = 18_600 + Math.floor(Math.random() * 1000);
      const probe = createServer();
      probe.once("error", (err) => (left > 0 ? attempt(left - 1) : reject(err)));
      probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(port)));
    };
    attempt(20);
  });
}

/** Démarre un serveur AutoRip complet. `flag` : réponse du lecteur, null si l'indicateur est illisible. */
async function start(name: string, disc: Buffer | null, flag: number | null) {
  const dir = path.join(root, name);
  const bin = path.join(dir, "bin");
  const output = path.join(dir, "output");
  const device = path.join(dir, "disque");
  const calls = path.join(dir, "handbrake.log");
  mkdirSync(bin, { recursive: true });
  mkdirSync(output);
  // Un dossier à la place du disque : chaque lecture échoue, comme sur un disque illisible.
  if (disc) writeFileSync(device, disc);
  else mkdirSync(device);
  copyFileSync(path.join(root, "vide.db"), path.join(dir, "autorip.db"));

  const tool = (file: string, body: string) => {
    writeFileSync(path.join(bin, file), `#!/bin/sh\n${body}\n`);
    chmodSync(path.join(bin, file), 0o755);
  };
  tool("udevadm", "echo ID_CDROM_MEDIA=1; echo ID_CDROM_MEDIA_DVD=1; echo ID_FS_LABEL=TEST");
  tool("eject", "exit 0");
  tool("perl", flag === null ? "exit 1" : `echo ${flag}`);
  tool(
    "HandBrakeCLI",
    `echo "$*" >> '${calls}'
while [ $# -gt 0 ]; do [ "$1" = -o ] && { echo film > "$2"; exit 0; }; shift; done
echo 'JSON Title Set: {"TitleList":[{"Index":1,"Duration":{"Hours":0,"Minutes":5,"Seconds":0},"AudioList":[],"SubtitleList":[]}]}'`
  );

  const port = await freePort();
  const proc = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
    cwd: BACKEND,
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      DATABASE_URL: `file:${dir}/autorip.db`,
      OUTPUT_ROOT: output,
      OUTPUT_ROOT_MUSIC: output,
      DISC_DEVICE: device,
      HOST: "127.0.0.1",
      PORT: String(port),
    },
    stdio: "ignore",
  });
  servers.push(proc);

  const api = async (route: string, body?: unknown) => {
    const res = await fetch(`http://127.0.0.1:${port}/api${route}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, data: (await res.json()) as any };
  };
  const until = async (check: () => Promise<any>) => {
    for (let i = 0; i < 300; i++) {
      const value = await check().catch(() => null);
      if (value) return value;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`${name} : délai dépassé`);
  };
  await until(() => api("/health"));

  return {
    device,
    output,
    handbrakeCalls: () => (existsSync(calls) ? readFileSync(calls, "utf8").trim().split("\n") : []),
    analyse: async () => {
      await api("/disc/scan", {});
      return until(async () => {
        const { data } = await api("/disc/scan");
        return data.status === "scanning" ? null : data;
      });
    },
    rip: () =>
      api("/rip/batch", {
        items: [{ type: "film", titleIndex: 1, name: "Essai", audioTrackIds: [], subtitleTrackIds: [], encoder: "x264", quality: 50 }],
      }),
    jobs: async () => (await api("/jobs")).data,
    until,
  };
}

type Server = Awaited<ReturnType<typeof start>>;

async function assertRefused(s: Server, code: string, message: RegExp) {
  const scan = await s.analyse();
  assert.equal(scan.status, "failed");
  assert.equal(scan.errorCode, code);
  assert.match(scan.error, message);
  // Appel direct à l'API, sans passer par l'interface.
  const rip = await s.rip();
  assert.equal(rip.status, 422);
  assert.equal(rip.data.code, code);
  assert.match(rip.data.error, message);
  assert.deepEqual(s.handbrakeCalls(), [], "HandBrakeCLI ne doit jamais être lancé");
  assert.deepEqual(readdirSync(s.output), [], "rien ne doit être écrit");
  assert.equal(JSON.stringify(await s.jobs()).includes("Essai"), false, "aucune tâche ne doit être créée");
}

test("reconnaît un bloc brouillé", () => {
  assert.equal(classifySector(pack(false)), "clear");
  assert.equal(classifySector(pack(true)), "scrambled");
  assert.equal(classifySector(pack(true, 3)), "scrambled");
  assert.equal(classifySector(Buffer.alloc(2048)), "other");
  assert.equal(classifySector(Buffer.alloc(2048, 0xff)), "other");
});

test("échantillonne tout le disque sans dépasser la fin", () => {
  const total = 2_295_104;
  const positions = samplePositions(total);
  assert.equal(positions[0], 0);
  assert.equal(positions.at(-1), total - 16);
  assert.deepEqual(samplePositions(5), [0]);
});

test("serveur complet", { concurrency: true }, async (t) => {
  await Promise.all([
    t.test("refuse un disque annoncé protégé par le lecteur", async () => {
      await assertRefused(await start("css", image(), 1), "protected", MESSAGE);
    }),
    t.test("refuse un système de protection inconnu", async () => {
      await assertRefused(await start("autre", image(), 3), "protected", MESSAGE);
    }),
    t.test("refuse une copie gravée au contenu brouillé, même si le lecteur n'annonce rien", async () => {
      await assertRefused(await start("brouille", image(4500), 0), "protected", MESSAGE);
    }),
    t.test("refuse un disque invérifiable", async () => {
      await assertRefused(await start("illisible", null, null), "unverified", /^Impossible de vérifier/);
    }),
    t.test("copie un disque sans protection", async () => {
      const s = await start("clair", image(), 0);
      const scan = await s.analyse();
      assert.equal(scan.status, "done", scan.error);
      assert.equal((await s.rip()).status, 201);
      await s.until(async () => readdirSync(s.output).includes("Films"));
      await s.until(async () => readdirSync(path.join(s.output, "Films")).includes("Essai [DVDRip].mkv"));
    }),
    t.test("refuse le rip si le disque a été échangé après l'analyse", async () => {
      const s = await start("echange", image(), 0);
      assert.equal((await s.analyse()).status, "done");
      writeFileSync(s.device, image(300));
      const rip = await s.rip();
      assert.equal(rip.status, 422);
      assert.match(rip.data.error, MESSAGE);
      assert.equal(s.handbrakeCalls().some((c) => c.includes("-o ")), false);
      assert.deepEqual(readdirSync(s.output), []);
    }),
  ]);
});
