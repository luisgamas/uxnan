import { describe, expect, it } from 'vitest';

import { mount } from '../../test/render';
import { sourceContextFor } from '../../test/source';
import SourceItemPicker from './SourceItemPicker.svelte';

const commands = {
  source_context: () => sourceContextFor('github', 'team/sample'),
  source_change_list: () => [
    {
      number: 42,
      title: 'Improve project import',
      url: 'https://github.com/team/sample/pull/42',
      state: 'OPEN',
      draft: false,
      author: 'developer',
      headBranch: 'feature/import',
      baseBranch: 'main',
      updatedAt: '2026-08-08T12:00:00Z',
    },
    {
      number: 7,
      title: 'Polish workspace cards',
      url: 'https://github.com/team/sample/pull/7',
      state: 'OPEN',
      draft: false,
      author: 'maintainer',
      headBranch: 'feature/cards',
      baseBranch: 'main',
      updatedAt: '2026-08-07T12:00:00Z',
    },
  ],
};

describe('SourceItemPicker', () => {
  it('loads and selects an open pull request', async () => {
    const { screen, user } = mount(SourceItemPicker, {
      props: { active: true, repoPath: 'C:/projects/sample', kind: 'change' },
      commands,
    });

    await user.click(await screen.findByRole('option', { name: /#42 · Improve project import/ }));

    expect(screen.getByText(/Selected #42/)).toBeInTheDocument();
  });

  it('rejects a pasted URL that belongs to another project', async () => {
    const { screen, user } = mount(SourceItemPicker, {
      props: { active: true, repoPath: 'C:/projects/sample', kind: 'change' },
      commands,
    });
    const search = await screen.findByPlaceholderText('Search pull requests or paste a reference…');

    await user.type(search, 'https://github.com/team/other/pull/9{Enter}');

    expect(await screen.findByText('That URL belongs to a different project.')).toBeInTheDocument();
  });

  it('writes a GitLab merge request as !n and accepts its URL', async () => {
    const { screen, user } = mount(SourceItemPicker, {
      props: { active: true, repoPath: 'C:/projects/sample', kind: 'change' },
      commands: {
        ...commands,
        source_context: () => sourceContextFor('gitlab', 'group/sub/sample'),
        source_change_list: () => [
          {
            number: 12,
            title: 'Ship the deployer',
            url: 'https://gitlab.com/group/sub/sample/-/merge_requests/12',
            state: 'OPEN',
            isDraft: false,
            author: 'developer',
            headBranch: 'feature/deployer',
            baseBranch: 'main',
            updatedAt: '2026-08-08T12:00:00Z',
          },
        ],
      },
    });
    const search = await screen.findByPlaceholderText('Search merge requests or paste a reference…');
    expect(await screen.findByRole('option', { name: /!12 · Ship the deployer/ })).toBeInTheDocument();

    await user.type(search, 'https://gitlab.com/group/sub/sample/-/merge_requests/12{Enter}');

    expect(await screen.findByText(/Selected !12/)).toBeInTheDocument();
  });

  it('keeps a lone hash broad and resolves numeric searches to one match', async () => {
    const { screen, user } = mount(SourceItemPicker, {
      props: { active: true, repoPath: 'C:/projects/sample', kind: 'change' },
      commands,
    });
    const search = await screen.findByPlaceholderText('Search pull requests or paste a reference…');

    await user.type(search, '#');
    expect(screen.getAllByRole('option')).toHaveLength(2);

    await user.type(search, '42');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option')).toHaveAccessibleName(/#42 · Improve project import/);
  });
});
