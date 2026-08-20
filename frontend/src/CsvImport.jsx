// CsvImport.jsx — admin CSV upload with client-side preview + server result summary.
import React, { useState } from 'react';
import { importTickets } from './api.js';

export default function CsvImport({ onImported, onGoToWorkspace }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState([]);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function onFile(e) {
    const f = e.target.files && e.target.files[0];
    setFile(f); setResult(null); setError(null);
    if (!f) { setPreview([]); return; }
    const text = await f.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    setPreview(lines.slice(0, 4)); // header + first 3 rows
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (!file) return;
    setBusy(true); setError(null); setResult(null);
    try {
      const res = await importTickets(file);
      setResult(res);
      if (onImported && res.imported > 0) onImported();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="csvimport" data-testid="csvimport">
      <header className="analytics-head">
        <h2>Import historical tickets</h2>
        <span className="muted small">CSV · customers upserted by email · external ids preserved</span>
      </header>

      <form onSubmit={onSubmit} className="csv-form">
        <label className="csv-drop">
          <input type="file" accept=".csv,text/csv" onChange={onFile} data-testid="csv-file-input" />
          <span>{file ? file.name : 'Choose a CSV file…'}</span>
        </label>

        {preview.length > 0 && (
          <pre className="csv-preview" data-testid="csv-preview">{preview.join('\n')}</pre>
        )}

        <button type="submit" className="primary" disabled={!file || busy} data-testid="csv-submit">
          {busy ? 'Importing…' : 'Import'}
        </button>
      </form>

      {error && <div className="error">{error}</div>}

      {result && (
        <div className="csv-result" data-testid="csv-result">
          <p>
            <strong>{result.imported}</strong> imported · <strong>{result.skipped.length}</strong> skipped
          </p>
          {result.skipped.length > 0 && (
            <table className="tickets small-table">
              <thead>
                <tr><th>Row</th><th>Reason</th></tr>
              </thead>
              <tbody>
                {result.skipped.map((s) => (
                  <tr key={s.row}><td>{s.row}</td><td>{s.reason}</td></tr>
                ))}
              </tbody>
            </table>
          )}
          {onGoToWorkspace && (
            <p>
              <button type="button" className="ghost" onClick={onGoToWorkspace} data-testid="csv-goto-workspace">
                Go to workspace →
              </button>
            </p>
          )}
        </div>
      )}

      <div className="csv-help muted small">
        <p>Expected columns: subject, description, customer_email, customer_name (optional), category, status, priority, external_source, external_id, created_at, resolved_at.</p>
      </div>
    </div>
  );
}
