
import { vi } from 'vitest';
import {
  // CategoryTitle,
  // CopyShare, CopyUrlButtons,
  MusicPlayer,
  // ShareButton,
  // CategoryButtons,
  // TextUnderPlayer,
  MyButtons,
  makeHandleEnded,
  buildSource,
  normalizeUrl,
  isSoundCloud,
  buildSoundCloudEmbed,
} from 'src/containers/Songs/MusicPlayer';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import TSongs from 'test/testSongs';
import { BrowserRouter } from 'react-router';
import utils from 'src/containers/Songs/MusicPlayer/utils';
import type { Isong } from 'src/providers/Data.provider';

describe('MusicPlayer index', () => {
  it('is defined', () => {
    expect(MusicPlayer).toBeDefined();
    expect(TSongs).toBeDefined();
  });
  it('renders', () => {
    const song = {
      category: 'original',
      year: 2020,
      title: 'title',
      url: 'url',
      _id: 'songid',
      image: '',
      artist: '',
    };
    const editDialogState = { setShowEditDialog: vi.fn(), showEditDialog: false };
    const { container } = render(
      <BrowserRouter>
        <MusicPlayer songs={[song]} filterBy="originals" editDialogState={editDialogState} />
      </BrowserRouter>,
    );
    expect(container.firstChild).toHaveClass('container-fluid');
  });
  it('opens more songs in a new tab without an opener', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    try {
      render(
        <MyButtons
          playing={false}
          setPlaying={vi.fn()}
          index={0}
          songsState={[]}
          setIndex={vi.fn()}
          isSingle
          playerRef={{ current: null }}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'More Songs' }));
      expect(open).toHaveBeenCalledWith('https://web-jam.com/music/songs', '_blank', 'noopener');
    } finally {
      open.mockRestore();
    }
  });
  it('makeHandleEnded and runs it', () => {
    utils.next = vi.fn();
    const he = makeHandleEnded(0, [{ title: 'title', artist: 'me', album: 'test' } as Isong], vi.fn());
    he();
    expect(utils.next).toHaveBeenCalled();
  });
  it('buildSource detects YouTube', () => {
    expect(buildSource('https://youtube.com/watch?v=abc')).toEqual({
      type: 'video', sources: [{ src: 'https://youtube.com/watch?v=abc', provider: 'youtube' }],
    });
  });
  it('buildSource detects a self-hosted video file', () => {
    const src = buildSource('https://example.com/clip.mp4');
    expect(src.type).toBe('video');
    expect(src.sources[0].provider).toBeUndefined();
  });
  it('buildSource defaults to audio', () => {
    expect(buildSource('https://example.com/song.mp3').type).toBe('audio');
  });
  it('buildSource rewrites a Dropbox video link to raw and treats it as video', () => {
    const src = buildSource('https://www.dropbox.com/scl/fi/x/clip.mp4?rlkey=abc&dl=0');
    expect(src.type).toBe('video');
    expect(src.sources[0].src).toContain('raw=1');
    expect(src.sources[0].src).not.toContain('dl=0');
  });
  it('normalizeUrl appends raw=1 when no dl param', () => {
    expect(normalizeUrl('https://www.dropbox.com/s/x/clip.mp4')).toContain('?raw=1');
  });
  it('normalizeUrl leaves non-Dropbox urls untouched', () => {
    expect(normalizeUrl('https://example.com/clip.mp4?dl=0')).toBe('https://example.com/clip.mp4?dl=0');
  });
  it('isSoundCloud detects soundcloud urls', () => {
    expect(isSoundCloud('https://soundcloud.com/user/track')).toBe(true);
    expect(isSoundCloud('https://example.com/song.mp3')).toBe(false);
    expect(isSoundCloud(undefined)).toBe(false);
  });
  it('buildSoundCloudEmbed wraps the track url for the widget', () => {
    const embed = buildSoundCloudEmbed('https://soundcloud.com/user/track');
    expect(embed).toContain('https://w.soundcloud.com/player/?url=');
    expect(embed).toContain(encodeURIComponent('https://soundcloud.com/user/track'));
  });
  it('renders a SoundCloud iframe (not Plyr) for a soundcloud song', () => {
    const song = {
      category: 'originals', year: 2020, title: 'SC', url: 'https://soundcloud.com/u/t', _id: 'sc1', image: '', artist: '',
    };
    const editDialogState = { setShowEditDialog: vi.fn(), showEditDialog: false };
    const { container } = render(
      <BrowserRouter>
        <MusicPlayer songs={[song]} filterBy="originals" editDialogState={editDialogState} />
      </BrowserRouter>,
    );
    const iframe = container.querySelector('#mainPlayer iframe') as HTMLIFrameElement;
    expect(iframe).not.toBeNull();
    expect(iframe.getAttribute('src')).toContain('w.soundcloud.com/player');
    // Play/Pause is hidden for SoundCloud songs.
    expect(container.querySelector('#play-pause')).toBeNull();
  });
  it('renders unrecorded song with no player box and hides Play/Pause button', () => {
    const unrecordedSong: Isong = {
      category: 'original',
      title: 'Unrecorded Ballad',
      artist: 'Josh & Maria Sherman',
      _id: 'unrecorded-1',
    };
    const editDialogState = { setShowEditDialog: vi.fn(), showEditDialog: false };
    const { container } = render(
      <BrowserRouter>
        <MusicPlayer songs={[unrecordedSong]} filterBy="original" editDialogState={editDialogState} />
      </BrowserRouter>,
    );
    const playerDiv = container.querySelector('#mainPlayer');
    expect(playerDiv).not.toBeNull();
    expect(playerDiv).toHaveClass('unrecorded');
    // Play/Pause button is hidden when song has no url
    expect(container.querySelector('#play-pause')).toBeNull();
    // Next and Prev buttons remain
    expect(container.querySelector('#next')).not.toBeNull();
    expect(container.querySelector('#prev')).not.toBeNull();
  });
});
