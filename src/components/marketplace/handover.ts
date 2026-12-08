export interface HandoverRecord {
  stage: "pickup" | "delivery";
  at: string;
  method: "camera" | "pin" | "import" | "simulation";
  photo?: string;
  photoAt?: string;
  photoSha256?: string;
  sealNumber?: string;
  place?: string;
  location?: { latitude: number; longitude: number; accuracy: number };
  checklist?: {
    idChecked: boolean;
    contentChecked: boolean;
    sealIntact: boolean;
  };
}

export interface FlightDelay {
  id: string;
  at: string;
  duration: "+1h" | "+3h" | "Vol reprogrammé";
  details: string;
}

export const formatHandoverTime = (at: string) =>
  new Date(at).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

export const handoverSummary = (record: HandoverRecord) => {
  const placePart = record.place
    ? `à ${record.place} (lieu déclaré)`
    : record.location
      ? `à ${record.location.latitude.toFixed(5)}, ${record.location.longitude.toFixed(5)}`
      : "sans position GPS";
  const sealPart = record.sealNumber
    ? ` Scellé ${record.sealNumber} vérifié.`
    : "";
  return `Remise validée ${placePart} le ${formatHandoverTime(record.at)}.${sealPart}`;
};

export async function computeBlobSha256(
  blobOrDataUrl: Blob | string,
): Promise<string | undefined> {
  if (typeof crypto === "undefined" || !crypto.subtle) {
    return undefined;
  }
  try {
    let buffer: ArrayBuffer;
    if (typeof blobOrDataUrl === "string") {
      if (blobOrDataUrl.startsWith("data:")) {
        const commaIdx = blobOrDataUrl.indexOf(",");
        if (commaIdx === -1) return undefined;
        const header = blobOrDataUrl.slice(0, commaIdx);
        const body = blobOrDataUrl.slice(commaIdx + 1);
        if (header.includes(";base64")) {
          const binary = atob(body);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          buffer = bytes.buffer;
        } else {
          buffer = new TextEncoder().encode(decodeURIComponent(body)).buffer;
        }
      } else {
        buffer = new TextEncoder().encode(blobOrDataUrl).buffer;
      }
    } else {
      buffer = await blobOrDataUrl.arrayBuffer();
    }

    const digest = await crypto.subtle.digest("SHA-256", buffer);
    const bytes = new Uint8Array(digest);
    let hex = "";
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, "0");
    }
    return hex;
  } catch {
    return undefined;
  }
}

export function generateSealCode(convId: string): string {
  let hash = 2166136261;
  for (let i = 0; i < convId.length; i++) {
    hash ^= convId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const numeric = (Math.abs(hash) % 9000) + 1000;
  return `STEB-${numeric}`;
}
