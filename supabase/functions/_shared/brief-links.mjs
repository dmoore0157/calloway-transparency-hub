// Preserve genuine signup calls to action; only rewrite the explicit issue-sharing line.
export function issueShareLinks(body, archiveUrl) {
  return body.replace(/(^[ \t]*Share this issue:[ \t]*(?:\r?\n[ \t]*)?)https:\/\/(?:www\.)?opencalloway\.(?:org|com)\/brief\/(?:newsletter|issues)\/?(?=[ \t]*(?:\r?$))/gim, (_, label) => label + archiveUrl);
}
