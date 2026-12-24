import {icon} from '../icons.js';
import {$, button, labelButton, node} from '../core/dom.js';
import {layers, mixes} from '../audio.js';

const ATTRIBUTIONS_HTML = `
  <p>Kevin MacLeod，<a href="https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100163">Meditation Impromptu 01</a>、<a href="https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100394">Almost in F</a>。原曲以 <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> 提供。</p>
  <p>《Cat caffe》由 TAD 创作，收录于 <a href="https://opengameart.org/content/lofi-compilation">lofi Compilation</a>，以 CC0 发布。</p>
  <p>自然录音来自 <a href="https://github.com/rafaelmardojai/blanket/blob/master/SOUNDS_LICENSING.md">Blanket 署名清单</a>。雨声 <a href="https://freesound.org/s/524605/">alex36917</a>、雷雨 <a href="https://freesound.org/s/41739/">Digifish music</a> 使用 <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>。风声 <a href="https://freesound.org/s/217506/">felix.blume</a>、鸟鸣 <a href="https://freesound.org/s/156826/">kvgarlic</a>、溪流 <a href="https://freesound.org/s/333987/">gluckose</a> 使用 <a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0</a>。除溪流外，环境音由 Porrumentzio 编辑。本地随附上游录音，播放时调节增益。</p>
`;

export function createSoundPanel({sound, voice, toast}) {
  let playlistSignature = '';

  function playback() {
    sound.playing ? sound.pause() : sound.start();
  }

  document.querySelector('.audio-toggle').onclick = playback;
  $('quick-play').onclick = playback;
  $('previous').onclick = () => sound.step(-1);
  $('next').onclick = () => sound.step(1);

  const fadersHost = $('faders');
  for (const [id, label, glyph] of [['master', '总音量', 'volume-2'], ['voice', '小深的声音', 'audio-lines'], ['music', '音乐', 'music-2'], ...layers]) {
    const row = node('div', undefined, 'fader');
    const name = node('label');
    name.htmlFor = 'level-' + id;
    name.append(icon(glyph), label);

    const input = node('input');
    input.id = 'level-' + id;
    input.type = 'range';
    input.min = '0';
    input.max = '100';
    input.oninput = () => {
      sound.setLevel(id, input.value);
      if (id === 'voice' || id === 'master') voice.syncDucking();
    };

    const value = node('output');
    value.id = 'value-' + id;
    value.htmlFor = input.id;

    row.append(name, input, value);
    fadersHost.append(row);
  }

  const presetsHost = $('presets');
  for (const [name, preset] of Object.entries(mixes)) {
    const b = node('button', name);
    b.type = 'button';
    b.onclick = () => {
      for (const [key, value] of Object.entries(preset)) sound.setLevel(key, value);
    };
    presetsHost.append(b);
  }

  $('import-music').onchange = async e => {
    const input = e.target;
    input.disabled = true;
    try { await sound.import(Array.from(input.files)); }
    finally {
      input.value = '';
      input.disabled = false;
    }
  };

  $('attributions').innerHTML = ATTRIBUTIONS_HTML;

  function render() {
    const track = sound.track;
    $('track-name').textContent = $('sleeve-title').textContent = track.title;
    $('artist').textContent = track.artist;

    const name = sound.playing ? '暂停声景' : '播放声景';
    const glyph = sound.playing ? 'pause' : 'play';
    labelButton(document.querySelector('.audio-toggle'), name, glyph, false);
    labelButton($('quick-play'), name, glyph, false);

    for (const [k, v] of Object.entries(sound.levels)) {
      const slider = $('level-' + k);
      if (slider) {
        slider.value = String(v);
        $('value-' + k).textContent = v + '%';
      }
    }

    for (const b of presetsHost.children) {
      b.setAttribute('aria-pressed', String(Object.entries(mixes[b.textContent]).every(([k, v]) => sound.levels[k] === v)));
    }

    const sig = JSON.stringify(sound.tracks.map(t => t.id)) + track.id;
    if (sig === playlistSignature) return;
    playlistSignature = sig;

    const playlist = $('playlist');
    playlist.replaceChildren();
    for (const t of sound.tracks) {
      const row = node('div', undefined, 'track' + (t.id === track.id ? ' selected' : ''));
      const b = button('选择 ' + t.title, t.id === track.id ? 'audio-lines' : 'music-2');
      b.setAttribute('aria-pressed', String(t.id === track.id));
      const info = node('span', undefined, 'track-info');
      info.append(node('b', t.title), node('small', t.artist));
      b.append(info);
      b.onclick = () => sound.choose(t.id);
      row.append(b);
      if (t.local) {
        const rm = button('移除 ' + t.title, 'trash-2');
        rm.className = 'icon';
        rm.onclick = () => sound.remove(t.id).catch(() => toast('移除失败，请再试一次。'));
        row.append(rm);
      }
      playlist.append(row);
    }
  }

  return {render};
}
