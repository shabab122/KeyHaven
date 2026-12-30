import { useEffect, useState } from 'react';
import { api } from '../api';
import { Header } from '../components/Header';
import { Notice, useAction } from '../components/Common';

export function Comparison() {
  const [result, setResult] = useState(null);
  const { busy, error, perform } = useAction();
  useEffect(() => {
    document.title = 'Hash comparison · Keyhaven';
  }, []);
  return (
    <div className="home">
      <Header />
      <main id="main-content" tabIndex={-1} className="container dashboard comparison-page">
        <h1>Password hashing comparison</h1>
        <p>
          Uses a fixed public sample: <code>Keyhaven demo only: lilac river comet 927</code>.
        </p>
        <p>
          No real password is requested. The sample and results are never saved to the database or a
          file by the app.
        </p>
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            perform(async () => {
              try {
                setResult(await api('comparison', {}));
              } catch (err) {
                if (err.status === 401) return location.replace('/login');
                throw err;
              }
            })
          }
        >
          {busy ? 'Measuring…' : 'Run comparison'}
        </button>
        <Notice>{error}</Notice>
        <p>
          Three timed runs per algorithm after one warm-up. Times are server-side wall-clock
          medians. Limit: two requests per minute per account and IP; one active comparison per
          server process.
        </p>
        {result && (
          <>
            <Notice kind="success">
              Measured {new Date(result.measuredAt).toLocaleString()} · Node {result.runtime} ·{' '}
              {result.platform}. These results belong to the machine running the server.
            </Notice>
            <div
              className="table-scroll"
              tabIndex={0}
              role="region"
              aria-label="Hashing benchmark results"
            >
              <table>
                <caption>Measured median time in milliseconds; fresh salt for each hash</caption>
                <thead>
                  <tr>
                    <th>Algorithm</th>
                    <th>Settings</th>
                    <th>Memory setting</th>
                    <th>Hash (ms)</th>
                    <th>Verify (ms)</th>
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row) => (
                    <tr key={row.algorithm}>
                      <th scope="row">{row.algorithm}</th>
                      <td>{row.parameters}</td>
                      <td>{row.memory}</td>
                      <td>{row.hashMs.toFixed(2)}</td>
                      <td>{row.verifyMs.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {result.rows.map((row) => (
              <section className="card hash-output" key={row.algorithm}>
                <h2>{row.algorithm} · sample hash output</h2>
                <pre>{row.output}</pre>
              </section>
            ))}
          </>
        )}
        <section className="card">
          <h2>Read the results carefully</h2>
          <p>
            Slower alone does not mean more secure. Algorithm design, memory cost, work settings,
            password strength and server load all matter. These timings do not measure resistance to
            password cracking.
          </p>
          <p>
            Argon2id is the preferred choice for new accounts. scrypt is a memory-hard alternative.
            bcrypt cost 12 is included for the course comparison and legacy accounts; it has no
            configurable memory-hard setting.
          </p>
          <p>
            Memory figures describe configured or approximate working memory, not measured process
            RAM. Background work, CPU and thermal state affect time.
          </p>
        </section>
      </main>
    </div>
  );
}
