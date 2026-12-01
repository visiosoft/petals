import { useState } from "react";
import { api } from "../auth";
import { useLocale } from "../locale";
import { useT } from "../strings";

/**
 * Uploads one photo or PDF (e.g. proof of payment) and reports its key.
 *   <FileUpload purpose="proof" value={proofKey} onChange={setProofKey} />
 */
export function FileUpload({ purpose = "proof", value, onChange }: { purpose?: "proof" | "document" | "issue"; value: string | null; onChange: (key: string | null) => void }) {
  const tr = useT();
  const { err } = useLocale();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const out = await api.upload(file, purpose, file.name);
      setName(file.name);
      onChange(out.key);
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="upload">
      {value ? (
        <div className="row gap8">
          <span className="badge ok">{tr("c.uploaded")}</span>
          <span className="small ellipsis">{name}</span>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => {
              onChange(null);
              setName(null);
            }}
          >
            {tr("c.removeFile")}
          </button>
        </div>
      ) : (
        <label className="btn secondary small file-btn">
          {busy ? tr("c.uploading") : tr("c.uploadFile")}
          <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" disabled={busy} onChange={(e) => void pick(e.target.files?.[0])} hidden />
        </label>
      )}
      {error && <span className="hint err">{error}</span>}
    </div>
  );
}
