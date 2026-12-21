import { useState } from 'react';

const inputs = [
  ['Orders per month', 2000, 1000000],
  ['Manual minutes per order', 6, 1440],
  ['Minutes with review', 3, 1440],
  ['Labour cost per hour', 32, 10000],
  ['Monthly automation cost', 480, 1000000],
] as const;
const cad = (value: number) =>
  value.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });
export default function ImpactCalculator() {
  const [values, setValues] = useState(() => inputs.map(([, initial]) => String(initial)));
  const [volume, before, after, wage, spend] = values.map(Number);
  const valid =
    values.every((s, i) => s.trim() !== '' && Number(s) >= 0 && Number(s) <= inputs[i][2]) &&
    Number.isInteger(volume);
  const hours = (volume * (before - after)) / 60;
  const benefit = hours * wage - spend;
  return (
    <section className="show-width impact" id="impact">
      <div className="micro">03 &nbsp; / &nbsp; Business case</div>
      <h2>What could automation save?</h2>
      <p>
        Explore a monthly scenario in Canadian dollars. These are editable assumptions. The figures project
        potential savings.
      </p>
      <div className="impact-grid">
        <div className="assumptions">
          {inputs.map(([label, , max], i) => (
            <label key={label}>
              {label}
              <input
                type="number"
                required
                min={0}
                step={i === 0 ? 1 : 0.01}
                max={max}
                value={values[i]}
                onChange={(e) => setValues(values.map((v, j) => (j === i ? e.target.value : v)))}
              />
            </label>
          ))}
        </div>
        <div className="estimate" role="status">
          {valid ? (
            <>
              <span>Estimated monthly value after costs</span>
              <strong>{cad(benefit)}</strong>
              <p>
                {Math.abs(hours).toLocaleString('en-CA', { maximumFractionDigits: 1 })} hours{' '}
                {hours < 0 ? 'added' : 'freed'} per month
              </p>
              <small>
                {cad(hours * wage)} in labour capacity less {cad(spend)} in operating costs. This excludes
                implementation costs.
              </small>
            </>
          ) : (
            <span>Enter valid, non-negative assumptions and a whole number of orders.</span>
          )}
        </div>
      </div>
    </section>
  );
}
