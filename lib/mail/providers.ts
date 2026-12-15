import { gmail } from "./gmail.ts";
import { outlook } from "./outlook.ts";
import { MailError, type Drive, type DriveFile, type Mailer, type Outgoing } from "./types.ts";

interface Shelf { folders: { id: string; name: string; parent?: string }[]; files: { folder: string; name: string; mime: string; size: number }[] }

/** A pretend Drive for trying the screen. Everything lands in window.__drive. A file whose name contains "nosave" is refused; a folder with the id "practice-gone" has vanished. */
function practiceDrive(): Drive {
  const shelf = () => ((window as unknown as { __drive?: Shelf }).__drive ??= { folders: [], files: [] });
  const wait = () => new Promise((r) => setTimeout(r, 60));
  return {
    canPick: true,
    connect: async () => ({ token: "practice-drive", expires: Date.now() + 3_600_000 }),
    pickFolder: async () => ({ id: "practice-parent", name: "Certificates 2026" }),
    async createFolder(name, _token, parentId) {
      await wait();
      if (parentId === "practice-gone") throw new MailError("That Drive folder can no longer be reached. Choose a folder again.", false, true);
      const id = `practice-folder-${shelf().folders.length + 1}`;
      shelf().folders.push({ id, name, parent: parentId });
      return { id, name, link: `https://drive.example.test/${id}` };
    },
    async pickFile(_token, kind) {
      await wait();
      return kind === "design" ? { id: "practice-design", name: "practice-design.png", mime: "image/png" } : { id: "practice-data", name: "practice-people.csv", mime: "text/csv" };
    },
    async download(source): Promise<DriveFile> {
      await wait();
      if (source.mime === "text/csv") return { name: source.name, mime: source.mime, bytes: new TextEncoder().encode("Full Name,Email\nPractice One,one@example.test\nPractice Two,two@example.test\n") };
      const canvas = Object.assign(document.createElement("canvas"), { width: 1600, height: 1131 });
      const paint = canvas.getContext("2d")!;
      paint.fillStyle = "#e9f0fb";
      paint.fillRect(0, 0, 1600, 1131);
      const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), "image/png"));
      return { name: source.name, mime: source.mime, bytes: new Uint8Array(await blob.arrayBuffer()) };
    },
    async upload(file: DriveFile, folderId) {
      await wait();
      if (file.name.toLowerCase().includes("nosave")) throw new MailError("Google Drive refused this file.");
      shelf().files.push({ folder: folderId, name: file.name, mime: file.mime, size: file.bytes.length });
    },
  };
}

/** Only for trying the screen: no real mail leaves. An address containing "fail" is refused, to show what that looks like. */
function practice(): Mailer {
  return {
    id: "practice",
    label: "Practice (nothing is sent)",
    signIn: async () => ({ address: "you@example.test", name: "Practice Sender", token: "practice", expires: Date.now() + 3_600_000 }),
    async send(message: Outgoing) {
      await new Promise((r) => setTimeout(r, 120));
      if (message.to.includes("fail")) throw new Error("The server refused this address.");
      ((window as unknown as { __sent?: Outgoing[] }).__sent ??= []).push(message);
    },
    signOut() {},
    drive: practiceDrive(),
  };
}

/** The ways to send that this site has been set up for. A provider with no client ID is left out. */
export function providers(): Mailer[] {
  const list: Mailer[] = [];
  // Written out in full so the build can put the values in.
  // Choosing a Drive folder also needs a browser API key and the Google project's number.
  const picker = process.env.NEXT_PUBLIC_GOOGLE_API_KEY && process.env.NEXT_PUBLIC_GOOGLE_APP_ID ? { apiKey: process.env.NEXT_PUBLIC_GOOGLE_API_KEY, appId: process.env.NEXT_PUBLIC_GOOGLE_APP_ID } : undefined;
  if (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID) list.push(gmail(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID, picker));
  if (process.env.NEXT_PUBLIC_MS_CLIENT_ID) list.push(outlook(process.env.NEXT_PUBLIC_MS_CLIENT_ID));
  if (process.env.NODE_ENV !== "production") list.push(practice());
  return list;
}
