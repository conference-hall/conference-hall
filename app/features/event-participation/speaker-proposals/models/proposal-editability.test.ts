import { canDelete, canEdit, canEditSubmitted } from './proposal-editability.ts';

const openCfp = {
  type: 'CONFERENCE' as const,
  cfpStart: new Date('2020-10-05T14:48:00.000Z'),
  cfpEnd: new Date('2090-10-05T14:48:00.000Z'),
  speakersCanEditAfterCfpClose: false,
};
const closedCfp = { ...openCfp, cfpEnd: new Date('2020-10-06T14:48:00.000Z') };
const closedCfpWithEditing = { ...closedCfp, speakersCanEditAfterCfpClose: true };

describe('canEditSubmitted', () => {
  it('is true for a submitted proposal when the CFP is open', () => {
    expect(canEditSubmitted({ isDraft: false, event: openCfp })).toBe(true);
  });

  it('is false for a submitted proposal when the CFP is closed', () => {
    expect(canEditSubmitted({ isDraft: false, event: closedCfp })).toBe(false);
  });

  it('is true for a submitted proposal when the CFP is closed and speakers can edit after CFP close', () => {
    expect(canEditSubmitted({ isDraft: false, event: closedCfpWithEditing })).toBe(true);
  });

  it('is false for a draft', () => {
    expect(canEditSubmitted({ isDraft: true, event: openCfp })).toBe(false);
  });
});

describe('canEdit', () => {
  it('is true for a draft when the CFP is closed', () => {
    expect(canEdit({ isDraft: true, event: closedCfp })).toBe(true);
  });

  it('is false for a submitted proposal when the CFP is closed', () => {
    expect(canEdit({ isDraft: false, event: closedCfp })).toBe(false);
  });

  it('is true for a submitted proposal when the CFP is closed and speakers can edit after CFP close', () => {
    expect(canEdit({ isDraft: false, event: closedCfpWithEditing })).toBe(true);
  });
});

describe('canDelete', () => {
  it('is true for a draft when the CFP is closed', () => {
    expect(canDelete({ isDraft: true, event: closedCfp })).toBe(true);
  });

  it('is true for a submitted proposal when the CFP is open', () => {
    expect(canDelete({ isDraft: false, event: openCfp })).toBe(true);
  });

  it('is false for a submitted proposal when the CFP is closed, even if speakers can edit after CFP close', () => {
    expect(canDelete({ isDraft: false, event: closedCfpWithEditing })).toBe(false);
  });
});
