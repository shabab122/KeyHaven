export function Meter({ result }) {
  const rating = result.valid
    ? result.score === 4
      ? 'Strong'
      : 'Good'
    : result.bytes > 72
      ? 'Too long'
      : result.count < 15
        ? 'Too short'
        : 'Weak';
  const level = !result.count
    ? 0
    : result.valid
      ? result.score
      : Math.min(2, 1 + Math.floor(result.count / 9));
  return (
    <div className="meter" id="strength" role="status">
      <div className={'bars level' + level} aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <i key={i} className={i <= level ? 'filled' : ''} />
        ))}
      </div>
      <div className="meter-row">
        <b>{result.count ? rating : 'Password strength'}</b>
        <span>
          {result.count} characters · {result.bytes}/72 bytes
        </span>
      </div>
      <p>
        {!result.count
          ? 'Use at least 15 characters and several unrelated words.'
          : result.message || 'This passphrase meets the requirements.'}
      </p>
    </div>
  );
}
