const fitScale = 1;
const fullEdgeDetailScale = 3;
const maxNotesLabeledAtFit = 16;
const noteLabelSpacingAtDoubleZoom = 90;
const viewportAreaPerSubfolderLabelPx2 = 17_000;

export function folderZoomDetail(scale: number, noteCount: number, viewportArea: number) {
	const zoomBeyondFit = Math.max(0, scale - fitScale);
	const zoomedIn = zoomBeyondFit > 0;
	const labelAllNotesAtFit = noteCount <= maxNotesLabeledAtFit;
	const edgeDetail = Math.min(1, zoomBeyondFit / (fullEdgeDetailScale - fitScale));

	return {
		zoomedIn,
		showNoteLabels: labelAllNotesAtFit || zoomedIn,
		noteLabelSpacing:
			labelAllNotesAtFit || !zoomedIn ? 0 : noteLabelSpacingAtDoubleZoom / zoomBeyondFit,
		noteLabelOpacity: labelAllNotesAtFit ? 1 : Math.min(1, zoomBeyondFit * 1.5),
		subfolderLabelLimit: Math.max(
			1,
			Math.ceil((viewportArea * scale ** 2) / viewportAreaPerSubfolderLabelPx2)
		),
		noteEdgeOpacity: 0.65 * edgeDetail,
		subfolderEdgeOpacity: 0.8 + 0.18 * edgeDetail,
		subfolderEdgeWidth: 1.45 + 0.4 * edgeDetail,
		surroundingNodeOpacity: 0.38 + 0.28 * edgeDetail,
		surroundingEdgeOpacity: 0.35 + 0.45 * edgeDetail,
		markerScale: Math.max(0.7, Math.min(1.9, Math.sqrt(scale))) / scale,
		noteHitWidth: scale > 2 || noteCount < 200 ? 8 : 3
	};
}

export type FolderZoomDetail = ReturnType<typeof folderZoomDetail>;
