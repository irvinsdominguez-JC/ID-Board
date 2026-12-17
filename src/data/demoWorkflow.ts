import {
  BoardState,
  CardContent,
  CardId,
  CardRevisionState,
  CustomCard,
  CustomCardContent,
  CustomPinNote,
  PinNote,
  StoryboardCard,
  WorkflowStepBox,
} from '../types/storyboard';

export const CARD_ORDER: CardId[] = ['gather-inputs', 'draft-workflow', 'review-draft'];

export const BRIEF_SCOPE_LINE = 'Revise only this step. Keep everything else unchanged.';

export const INITIAL_CARD_POSITIONS: Record<CardId, { x: number; y: number }> = {
  'gather-inputs': { x: 60, y: 120 },
  'draft-workflow': { x: 470, y: 80 },
  'review-draft': { x: 930, y: 120 },
};

export const SAMPLE_OUTPUTS: Record<CardId, CardContent> = {
  'gather-inputs': {
    summary:
      'Collected core project constraints, audience scope, and delivery rules for the onboarding workflow.',
    bullets: [
      'Source materials: Customer kickoff notes and support FAQ',
      'Target cadence: 3-step triage before team handoff',
      'Constraint: Flag billing or account access items for human sign-off',
    ],
  },
  'draft-workflow': {
    summary:
      'Structured a four-stage sequential workflow from intake parsing to final team summary.',
    bullets: [
      'Connected 4 stages with explicit handoff checks',
      'Separated automated tagging from final human confirmation',
    ],
    workflowSteps: [
      {
        id: 'step-parse',
        index: 1,
        label: 'Parse intake',
        detail: 'Extract sender, topic, and urgency cues from incoming notes.',
      },
      {
        id: 'step-route',
        index: 2,
        label: 'Classify & route',
        detail: 'Assign owner queue and mark billing requests for review.',
      },
      {
        id: 'step-draft',
        index: 3,
        label: 'Draft response',
        detail: 'Assemble next-step checklist using approved FAQ snippets.',
      },
      {
        id: 'step-handoff',
        index: 4,
        label: 'Handoff summary',
        detail: 'Post concise brief to the channel before sending.',
      },
    ],
  },
  'review-draft': {
    summary:
      'Checked the drafted workflow against constraints and noted two areas to tighten before launch.',
    bullets: [
      'Verified billing requests never auto-send without approval',
      'Suggested adding a fallback owner when urgency is unclear',
      'Recommended shortening the handoff summary to 3 lines',
    ],
  },
};

export function createInitialCards(): Record<CardId, StoryboardCard> {
  return {
    'gather-inputs': {
      id: 'gather-inputs',
      order: 1,
      title: 'Gather inputs',
      subtitle: 'Collect context, constraints, and source notes',
      status: 'Queued',
      revealed: true,
      position: { ...INITIAL_CARD_POSITIONS['gather-inputs'] },
      content: null,
    },
    'draft-workflow': {
      id: 'draft-workflow',
      order: 2,
      title: 'Draft workflow',
      subtitle: 'Map connected stages and handoff rules',
      status: 'Queued',
      revealed: false,
      position: { ...INITIAL_CARD_POSITIONS['draft-workflow'] },
      content: null,
    },
    'review-draft': {
      id: 'review-draft',
      order: 3,
      title: 'Review draft',
      subtitle: 'Check edge cases, safety rules, and clarity',
      status: 'Queued',
      revealed: false,
      position: { ...INITIAL_CARD_POSITIONS['review-draft'] },
      content: null,
    },
  };
}

export function createInitialRevisions(): Record<CardId, CardRevisionState> {
  return {
    'gather-inputs': {
      cardId: 'gather-inputs',
      brief: '',
      preview: null,
      status: 'idle',
      acceptedCount: 0,
      lastUpdatedAt: null,
    },
    'draft-workflow': {
      cardId: 'draft-workflow',
      brief: '',
      preview: null,
      status: 'idle',
      acceptedCount: 0,
      lastUpdatedAt: null,
    },
    'review-draft': {
      cardId: 'review-draft',
      brief: '',
      preview: null,
      status: 'idle',
      acceptedCount: 0,
      lastUpdatedAt: null,
    },
  };
}

export function createInitialBoardState(): BoardState {
  return {
    version: 1,
    demoState: 'idle',
    cards: createInitialCards(),
    pins: [],
    revisions: createInitialRevisions(),
    branches: [],
    branchPins: [],
    branchRevisions: {},
    viewport: null,
  };
}

/**
 * Ensures the standalone scope-isolation instruction line is always included in copied briefs,
 * even if the user edited or deleted it in the brief editor.
 */
export function ensureBriefScopeLine(brief: string): string {
  const normalizedLines = brief.split(/\r?\n/).map((line) => line.trim());
  if (normalizedLines.includes(BRIEF_SCOPE_LINE)) {
    return brief;
  }
  const trimmed = brief.trimEnd();
  return trimmed.length > 0 ? `${trimmed}\n\n${BRIEF_SCOPE_LINE}` : BRIEF_SCOPE_LINE;
}

/**
 * Builds a structured, editable revision brief derived strictly from this single demo card's
 * own content and its own pinned notes. Never reads any other card.
 */
export function buildCardRevisionBrief(card: StoryboardCard, pinsForThisCard: PinNote[]): string {
  const isolatedPins = pinsForThisCard.filter((pin) => pin.cardId === card.id);
  const lines: string[] = [];

  lines.push(`Card: ${card.title}`);
  lines.push(BRIEF_SCOPE_LINE);

  if (card.content) {
    lines.push('');
    lines.push(`Current summary: ${card.content.summary}`);
    if (card.content.workflowSteps && card.content.workflowSteps.length > 0) {
      lines.push('');
      lines.push('Current workflow steps:');
      card.content.workflowSteps.forEach((step) => {
        lines.push(`- ${step.index}. ${step.label}: ${step.detail}`);
      });
    } else if (card.content.bullets.length > 0) {
      lines.push('');
      lines.push('Current points:');
      card.content.bullets.forEach((bullet) => {
        lines.push(`- ${bullet}`);
      });
    }
  }

  lines.push('');
  lines.push('Pinned notes on this card:');
  if (isolatedPins.length === 0) {
    lines.push('- (No pinned notes yet — type requested changes below)');
  } else {
    isolatedPins.forEach((pin, idx) => {
      const target = pin.stepLabel ? ` [on "${pin.stepLabel}"]` : '';
      const noteText = pin.text.trim() || '(empty note)';
      lines.push(`${idx + 1}. Pin #${idx + 1}${target}: ${noteText}`);
    });
  }

  lines.push('');
  lines.push('Requested change:');
  if (isolatedPins.length > 0) {
    const summarizedRequests = isolatedPins
      .map((p) => {
        const text = p.text.trim();
        if (!text) return null;
        return p.stepLabel ? `Update "${p.stepLabel}" (${text})` : text;
      })
      .filter(Boolean);
    lines.push(
      summarizedRequests.length > 0
        ? summarizedRequests.join('; ')
        : 'Clarify scope and tighten wording based on the pinned spots.'
    );
  } else {
    lines.push('Tighten wording and make the output more actionable.');
  }

  return lines.join('\n');
}

function extractBriefRequests(
  brief: string,
  pins: Array<{ text: string; stepLabel?: string }>
): string[] {
  const requests: string[] = [];

  const reqMarker = 'Requested change:';
  const markerIdx = brief.indexOf(reqMarker);
  if (markerIdx !== -1) {
    const afterMarker = brief.slice(markerIdx + reqMarker.length).trim();
    if (afterMarker) {
      afterMarker
        .split(/\n|;/)
        .map((s) => s.replace(/^[-*\d.)\s]+/, '').trim())
        .filter(
          (s) =>
            s.length > 0 &&
            s !== BRIEF_SCOPE_LINE &&
            !s.startsWith('(No pinned notes')
        )
        .forEach((item) => requests.push(item));
    }
  } else {
    // If the user completely rewrote the brief without the "Requested change:" header,
    // gather their edited non-empty lines while ignoring the standalone scope line.
    brief
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(
        (s) =>
          s.length > 0 &&
          s !== BRIEF_SCOPE_LINE &&
          !s.startsWith('Card:') &&
          !s.startsWith('Current ') &&
          !s.startsWith('Pinned notes')
      )
      .forEach((item) => requests.push(item));
  }

  pins.forEach((pin) => {
    const t = pin.text.trim();
    if (t && t !== BRIEF_SCOPE_LINE && !requests.some((r) => r.toLowerCase().includes(t.toLowerCase()))) {
      requests.push(pin.stepLabel ? `${pin.stepLabel}: ${t}` : t);
    }
  });

  return requests;
}

/**
 * Generates a deterministic canned sample revision strictly from the single demo card's
 * current content, its own pinned notes, and the user's edited brief.
 */
export function generateSampleRevision(
  card: StoryboardCard,
  pinsForThisCard: PinNote[],
  editedBrief: string
): CardContent {
  const isolatedPins = pinsForThisCard.filter((pin) => pin.cardId === card.id);
  const current = card.content ?? SAMPLE_OUTPUTS[card.id];
  const requests = extractBriefRequests(editedBrief, isolatedPins);
  const primaryNote =
    requests[0] ?? 'Clarify responsibilities and make each point more concrete';

  if (card.id === 'draft-workflow' && current.workflowSteps) {
    const updatedSteps: WorkflowStepBox[] = current.workflowSteps.map((step) => {
      const matchingPin = isolatedPins.find(
        (p) => p.stepId === step.id && p.text.trim().length > 0
      );
      if (matchingPin) {
        return {
          ...step,
          detail: `${step.detail.replace(/\.$/, '')} — Revised per note: "${matchingPin.text.trim()}".`,
        };
      }
      return { ...step };
    });

    const hadStepSpecificPin = isolatedPins.some(
      (p) => p.stepId && p.text.trim().length > 0
    );

    if (!hadStepSpecificPin && updatedSteps.length > 1) {
      const targetIdx = updatedSteps.length >= 2 ? 1 : 0;
      updatedSteps[targetIdx] = {
        ...updatedSteps[targetIdx],
        detail: `${updatedSteps[targetIdx].detail.replace(/\.$/, '')} (${primaryNote}).`,
      };
    }

    const revisedBullets = [
      ...current.bullets.slice(0, 1),
      `Revised step flow to address: ${primaryNote}`,
      ...(requests.length > 1 ? [`Additional note applied: ${requests[1]}`] : []),
    ];

    return {
      summary: `Updated the 4-stage workflow draft to incorporate ${
        isolatedPins.length > 0 ? `${isolatedPins.length} pinned note${isolatedPins.length > 1 ? 's' : ''}` : 'your revision brief'
      }.`,
      bullets: revisedBullets,
      workflowSteps: updatedSteps,
    };
  }

  if (card.id === 'gather-inputs') {
    const revisedBullets = [
      ...current.bullets.slice(0, 2),
      `Refined scope: ${primaryNote}`,
      ...(requests.length > 1 ? [`Added constraint: ${requests[1]}`] : []),
    ];

    return {
      summary: `Tightened input requirements and constraints based on ${
        isolatedPins.length > 0 ? 'pinned card feedback' : 'the edited brief'
      }.`,
      bullets: revisedBullets,
    };
  }

  // review-draft
  const revisedBullets = [
    current.bullets[0] ?? 'Verified approval rule for sensitive account actions',
    `Updated review check: ${primaryNote}`,
    ...(requests.length > 1
      ? [`Follow-up adjustment: ${requests[1]}`]
      : ['Trimmed handoff summary format to two clear action lines']),
  ];

  return {
    summary: `Revised the review findings to reflect ${
      isolatedPins.length > 0 ? 'your pinned feedback on this card' : 'the updated brief'
    }.`,
    bullets: revisedBullets,
  };
}

/**
 * Builds an editable revision brief derived strictly from a single custom card's
 * title, multiline body, and its own pinned notes.
 */
export function buildCustomCardRevisionBrief(
  card: CustomCard,
  pinsForThisCard: CustomPinNote[]
): string {
  const isolatedPins = pinsForThisCard.filter((pin) => pin.cardId === card.id);
  const lines: string[] = [];

  lines.push(`Card: ${card.title}`);
  lines.push(BRIEF_SCOPE_LINE);
  lines.push('');
  lines.push('Current body:');
  lines.push(card.body.trim().length > 0 ? card.body.trim() : '(Empty body)');

  lines.push('');
  lines.push('Pinned notes on this card:');
  if (isolatedPins.length === 0) {
    lines.push('- (No pinned notes yet — type requested changes below)');
  } else {
    isolatedPins.forEach((pin, idx) => {
      const noteText = pin.text.trim() || '(empty note)';
      lines.push(`${idx + 1}. Pin #${idx + 1}: ${noteText}`);
    });
  }

  lines.push('');
  lines.push('Requested change:');
  if (isolatedPins.length > 0) {
    const summarized = isolatedPins
      .map((p) => p.text.trim())
      .filter((t) => t.length > 0);
    lines.push(
      summarized.length > 0
        ? summarized.join('; ')
        : 'Clarify and refine this card based on the pinned notes.'
    );
  } else {
    lines.push('Clarify the next actions and tighten the wording in this card.');
  }

  return lines.join('\n');
}

/**
 * Generates a simulated sample revision strictly from the custom card's own title,
 * multiline body, its own pins, and user edits to its brief. Never uses demo card canned text.
 */
export function generateCustomCardSampleRevision(
  card: CustomCard,
  pinsForThisCard: CustomPinNote[],
  editedBrief: string
): CustomCardContent {
  const isolatedPins = pinsForThisCard.filter((pin) => pin.cardId === card.id);
  const requests = extractBriefRequests(editedBrief, isolatedPins);

  const originalLines = card.body
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0);

  const pinNotes = isolatedPins
    .map((p) => p.text.trim())
    .filter((t) => t.length > 0 && t !== BRIEF_SCOPE_LINE);

  // Merge user's requested changes from pins & brief edits directly onto their card's content
  const extraRequests = requests.filter(
    (req) =>
      !pinNotes.some((note) => req.toLowerCase() === note.toLowerCase()) &&
      !originalLines.some((line) => line.toLowerCase() === req.toLowerCase())
  );

  const allChanges = [...pinNotes, ...extraRequests];

  const revisedLines: string[] = [];
  if (originalLines.length > 0) {
    // Preserve the user's card content and refine the leading/relevant line when changes exist
    originalLines.forEach((line, idx) => {
      if (idx === originalLines.length - 1 && allChanges.length > 0) {
        revisedLines.push(line);
      } else {
        revisedLines.push(line);
      }
    });
  } else {
    revisedLines.push(`${card.title} — updated draft`);
  }

  if (allChanges.length > 0) {
    revisedLines.push('');
    revisedLines.push(`Updated for ${card.title}:`);
    allChanges.forEach((change) => {
      revisedLines.push(`- ${change}`);
    });
  } else {
    revisedLines.push('');
    revisedLines.push(`Refined "${card.title}" for clearer owner handoff and next steps.`);
  }

  return {
    title: card.title,
    body: revisedLines.join('\n'),
  };
}

export function buildSimulatedDemoBranchContent(
  parentTitle: string,
  parentSummaryOrBody: string,
  steerPrompt: string
): { title: string; body: string } {
  const cleanedPrompt = steerPrompt.trim();
  const baseBody = parentSummaryOrBody.trim();
  const lines = [
    baseBody ? baseBody : `Branched from "${parentTitle}".`,
    '',
    `Simulated branch direction: ${cleanedPrompt}`,
  ];
  return {
    title: `${parentTitle} — Branch`,
    body: lines.join('\n'),
  };
}
