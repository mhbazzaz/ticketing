import { security_settings } from "../database/schema";
import { ForbiddenException, BadRequestException } from "@nestjs/common";
import { Connection } from "../core";
export async function passwordPolicy(db: Connection, p: string) {
  const s = (await db.select().from(security_settings))[0];
  if (
    p.length < s.minimum ||
    (s.complex &&
      (!/\p{L}/u.test(p) || !/[0-9۰-۹]/.test(p) || !/[\p{P}\p{S}]/u.test(p)))
  )
    throw new BadRequestException("رمز عبور با سیاست سازمان سازگار نیست");
}
export async function filePolicy(db: Connection, name: string, data: Buffer) {
  const [{ extensions, mime }] = await db.select().from(security_settings);
  const ext = name.split(".").pop()?.toLowerCase();
  const sig = data.subarray(0, 8).toString("hex");
  const type =
    sig === "89504e470d0a1a0a"
      ? "image/png"
      : sig.startsWith("ffd8ff")
        ? "image/jpeg"
        : sig.startsWith("255044462d")
          ? "application/pdf"
          : sig.startsWith("504b0304")
            ? "application/zip"
            : sig.startsWith("47494638")
              ? "image/gif"
              : !data.includes(0) && !data.toString("utf8").includes("\ufffd")
                ? "text/plain"
                : "application/octet-stream";
  if (
    data.length > 2097152 ||
    (extensions.length && !extensions.includes(ext ?? "")) ||
    (mime.length && !mime.includes(type))
  )
    throw new ForbiddenException();
}
