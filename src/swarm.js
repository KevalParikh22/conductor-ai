const SEVERITY = { unknown: 0, low: 1, medium: 2, high: 3, critical: 4 };

function sameFile(a, b) {
  const left = String(a || '').replace(/^\.\//, '');
  const right = String(b || '').replace(/^\.\//, '');
  return left === right || left.endsWith(`/${right}`) || right.endsWith(`/${left}`);
}

function rank(severity) { return SEVERITY[String(severity || 'unknown').toLowerCase()] ?? 0; }

/** Group nearby findings raised by distinct reviewers. */
export function agreeFindings(reviews) {
  const groups = [];
  for (const review of reviews) {
    for (const finding of review.findings || []) {
      const group = groups.find((g) => !g.by.includes(review.name)
        && sameFile(g.file, finding.file) && Math.abs(g.line - finding.line) <= 3);
      if (group) {
        group.by.push(review.name);
        group.members.push(finding);
        if (rank(finding.severity) > rank(group.severity)) group.severity = finding.severity;
      } else {
        groups.push({ file: finding.file, line: finding.line, severity: finding.severity, text: finding.text, by: [review.name], members: [finding] });
      }
    }
  }
  const agreedGroups = groups.filter((g) => g.by.length > 1);
  const agreed = agreedGroups.map(({ members, ...g }) => g);
  const singles = [];
  for (const review of reviews) {
    for (const finding of review.findings || []) {
      const used = agreedGroups.some((g) => g.by.includes(review.name) && g.members.includes(finding));
      if (!used) singles.push({ ...finding, by: [review.name] });
    }
  }
  return { agreed, single: singles };
}

/** A change request needs support from at least half of the reviewers. */
export function swarmVerdict(reviews, agreed) {
  const requested = reviews.filter((r) => String(r.verdict || '').toUpperCase() === 'CHANGES_REQUESTED').length;
  return reviews.length && requested >= Math.ceil(reviews.length / 2) || agreed.length
    ? 'CHANGES_REQUESTED' : 'APPROVE';
}
