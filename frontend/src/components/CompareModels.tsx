import { useState } from 'react';
import { statsApi } from '../api/client';

export default function CompareModels() {
  const [text, setText] = useState(
    'The invoice has two charges for the same subscription. Can you send a refund?'
  );
  const [result, setResult] = useState<Awaited<ReturnType<typeof statsApi.classify>>>();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="compare-models"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(false);
        setBusy(true);
        try {
          setResult(await statsApi.classify(text));
        } catch {
          setError(true);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Try a fictional support message
        <textarea
          value={text}
          rows={3}
          disabled={busy}
          required
          maxLength={2000}
          onChange={(e) => {
            setText(e.target.value);
            setResult(undefined);
          }}
        />
      </label>
      <button className="show-button primary" disabled={busy || !text.trim()}>
        {busy ? 'Checking…' : 'Compare predictions'}
      </button>
      <div role="status">
        {error
          ? 'Could not reach the local classifier.'
          : result && (
              <>
                <div>
                  <b>Rules</b> {result.rules} &nbsp; · &nbsp; <b>Naive Bayes</b>{' '}
                  {result.tag || 'No matching vocabulary'}
                </div>
                {result.evidence.length > 0 && (
                  <div>
                    Words favoring the top model category over the runner-up · {result.evidence.join(', ')}
                  </div>
                )}
              </>
            )}
      </div>
    </form>
  );
}
