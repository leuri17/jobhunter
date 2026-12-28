// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { jobPayload } from './job-test-fixtures';
import { JobScoreSection } from './job-score-section';
import type { GetJobResponse } from '@/lib/types';

afterEach(cleanup);

type Score = GetJobResponse['currentScore'];

const SCORED: Score = {
  overallScore: 82,
  displayScore: '82.0',
  categoryScores: [
    { category: 'technicalSkills', score: 90, explanation: 'Strong TypeScript match.' },
    { category: 'seniorityFit', score: 70, explanation: 'Slightly senior for the band.' },
  ],
  explanation: 'Good overall match.',
  matches: ['TypeScript', 'React'],
  gaps: ['Go'],
  concerns: ['On-site five days a week'],
  inferredSeniority: 'senior',
  recommendationSummary: 'Worth a call.',
  timestamp: '2026-12-20T09:00:00.000Z',
  hasHistory: true,
  success: true,
  errorCode: null,
  model: 'gpt-5.6-sol',
  reasoningEffort: 'medium',
  promptVersion: 'prompt-v1',
  rubricVersion: 'rubric-v1',
};

const UNSCORED: Score = { ...jobPayload(7, null).currentScore };

describe('JobScoreSection', () => {
  it('renders nothing at all when the job has no score', () => {
    const { container } = render(<JobScoreSection score={UNSCORED} />);

    expect(container.innerHTML).toBe('');
  });

  it('renders nothing when the active score attempt failed', () => {
    const { container } = render(
      <JobScoreSection
        score={{ ...SCORED, success: false, errorCode: 'scoring_provider_error' }}
      />,
    );

    expect(container.innerHTML).toBe('');
  });

  it('renders nothing when a successful score carries no number', () => {
    const { container } = render(
      <JobScoreSection score={{ ...SCORED, overallScore: null, displayScore: null }} />,
    );

    expect(container.innerHTML).toBe('');
  });

  it('shows the overall score, the recommendation and the inferred seniority', () => {
    render(<JobScoreSection score={SCORED} />);

    expect(screen.getByText('82.0')).toBeDefined();
    expect(screen.getByText('Worth a call.')).toBeDefined();
    expect(screen.getByText('senior')).toBeDefined();
  });

  it('renders one meter per category with its explanation', () => {
    render(<JobScoreSection score={SCORED} />);

    expect(screen.getByText('technicalSkills')).toBeDefined();
    expect(screen.getByText('Strong TypeScript match.')).toBeDefined();
    expect(screen.getByText('seniorityFit')).toBeDefined();
    expect(screen.getByText('Slightly senior for the band.')).toBeDefined();
    expect(screen.getAllByTestId('score-meter')).toHaveLength(2);
  });

  it('renders matches, gaps and concerns as three labelled lists', () => {
    render(<JobScoreSection score={SCORED} />);

    expect(screen.getByRole('list', { name: 'Matches' })).toBeDefined();
    expect(screen.getByRole('list', { name: 'Gaps' })).toBeDefined();
    expect(screen.getByRole('list', { name: 'Concerns' })).toBeDefined();
    expect(screen.getByText('TypeScript')).toBeDefined();
    expect(screen.getByText('Go')).toBeDefined();
    expect(screen.getByText('On-site five days a week')).toBeDefined();
  });

  it('renders no heading for an empty list', () => {
    render(<JobScoreSection score={{ ...SCORED, gaps: [], concerns: [] }} />);

    expect(screen.getByRole('list', { name: 'Matches' })).toBeDefined();
    expect(screen.queryByRole('list', { name: 'Gaps' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Concerns' })).toBeNull();
  });

  it('renders nothing for a score with no categories and no lists', () => {
    render(
      <JobScoreSection
        score={{ ...SCORED, categoryScores: [], matches: [], gaps: [], concerns: [] }}
      />,
    );

    expect(screen.queryAllByTestId('score-meter')).toHaveLength(0);
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getByText('82.0')).toBeDefined();
  });
});
