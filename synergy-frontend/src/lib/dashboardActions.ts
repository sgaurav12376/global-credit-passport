export type HomeShare = { shareId: string; status: string; review: {status: string} };
export type HomeDocument = {status: string};
export function dashboardActions(shares: HomeShare[], documents: Record<string, HomeDocument[] | undefined>) {
  return shares.filter(s => s.status === 'ACTIVE').map(s => {
    const requests = documents[s.shareId];
    const uploads = requests?.filter(r => r.status === 'REQUESTED' || r.status === 'REPLACEMENT_REQUESTED').length;
    const reply = s.review.status === 'INFORMATION_REQUESTED';
    const label = uploads ? `${uploads} document${uploads === 1 ? '' : 's'} to upload${reply ? ' · reply requested' : ''}` : reply ? 'Reply requested' : requests === undefined ? 'Document status unavailable' : 'No action needed';
    return {shareId:s.shareId, uploads, reply, label, needsAction: Boolean(uploads || reply), unknown: requests === undefined};
  });
}
