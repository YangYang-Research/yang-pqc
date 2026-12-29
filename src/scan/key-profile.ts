/** Per-key material assessment (C9). */
export type KeyMaterialKind =
  | "rsa"
  | "ecdsa"
  | "ed25519"
  | "x25519"
  | "dsa"
  | "ssh"
  | "pq_kem"
  | "pq_sig"
  | "unknown";

export type KeyGrade = "adequate" | "weak" | "critical" | "pq_ready";

export interface KeyProfile {
  kind: KeyMaterialKind;
  bits?: number;
  /** NIST / OpenSSL curve name when EC (e.g. prime256v1, secp384r1). */
  curve?: string;
  /** Human label: RSA-2048, P-256, Ed25519, ML-DSA-65. */
  label: string;
  grade: KeyGrade;
  pq_algorithm?: string;
}

const PQ_SIG_RE = /\b(ML-DSA|ML_DSA|Dilithium|SLH-DSA|SPHINCS)/i;
const PQ_KEM_RE = /\b(ML-KEM|ML_KEM|Kyber|MLKEM)/i;

export function detectPqAlgorithmInText(text: string): string | undefined {
  const kem = PQ_KEM_RE.exec(text)?.[0];
  if (kem) return kem.replace(/_/g, "-");
  const sig = PQ_SIG_RE.exec(text)?.[0];
  if (sig) return sig.replace(/_/g, "-");
  return undefined;
}

export function gradeRsa(bits: number | undefined): KeyGrade {
  if (!bits) return "weak";
  if (bits < 2048) return "critical";
  if (bits < 3072) return "weak";
  return "adequate";
}

export function gradeEcCurve(curve: string | undefined): KeyGrade {
  if (!curve) return "weak";
  const c = curve.toLowerCase();
  if (c.includes("384") || c.includes("521") || c === "secp384r1" || c === "secp521r1") {
    return "adequate";
  }
  if (c.includes("256") || c === "prime256v1" || c === "secp256r1") return "weak";
  return "weak";
}

export function curveDisplayName(curve: string | undefined): string | undefined {
  if (!curve) return undefined;
  const c = curve.toLowerCase();
  if (c === "prime256v1" || c === "secp256r1") return "P-256";
  if (c === "secp384r1") return "P-384";
  if (c === "secp521r1") return "P-521";
  return curve;
}

export function buildKeyProfile(opts: {
  keyType?: string;
  bits?: number;
  namedCurve?: string;
  pemLabel?: string;
  textContext?: string;
  sshPrefix?: string;
}): KeyProfile {
  const pq = opts.textContext ? detectPqAlgorithmInText(opts.textContext) : undefined;
  if (pq) {
    const kind: KeyMaterialKind = PQ_KEM_RE.test(pq) ? "pq_kem" : "pq_sig";
    return {
      kind,
      label: pq,
      grade: "pq_ready",
      pq_algorithm: pq,
    };
  }

  if (opts.sshPrefix) {
    const pref = opts.sshPrefix;
    if (pref === "ssh-rsa") {
      return { kind: "ssh", label: pref, grade: "weak", bits: 2048 };
    }
    if (pref.startsWith("ecdsa-sha2-nistp256")) {
      return { kind: "ssh", label: "P-256 (ssh)", grade: "weak", curve: "nistp256" };
    }
    if (pref.startsWith("ecdsa-sha2-nistp384")) {
      return { kind: "ssh", label: "P-384 (ssh)", grade: "adequate", curve: "nistp384" };
    }
    if (pref === "ssh-ed25519") {
      return { kind: "ed25519", label: "Ed25519", grade: "weak" };
    }
    return { kind: "ssh", label: pref, grade: "weak" };
  }

  const t = opts.keyType ?? "unknown";
  if (t === "rsa") {
    const bits = opts.bits;
    return {
      kind: "rsa",
      bits,
      label: bits ? `RSA-${bits}` : "RSA",
      grade: gradeRsa(bits),
    };
  }
  if (t === "ec") {
    const curve = opts.namedCurve;
    const disp = curveDisplayName(curve);
    return {
      kind: "ecdsa",
      curve,
      label: disp ? `ECDSA ${disp}` : "ECDSA",
      grade: gradeEcCurve(curve),
    };
  }
  if (t === "ed25519" || t === "x25519") {
    return {
      kind: t === "ed25519" ? "ed25519" : "x25519",
      label: t === "ed25519" ? "Ed25519" : "X25519",
      grade: "weak",
    };
  }
  if (t === "dsa") {
    return { kind: "dsa", label: "DSA", grade: "critical" };
  }

  const label = opts.pemLabel ?? "unknown";
  return { kind: "unknown", label, grade: "weak" };
}