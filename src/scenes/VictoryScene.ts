import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT, ZOOM, COLORS, FONT_FAMILY, UI_SCALE } from '../utils/constants';
import { t } from '../i18n/i18n';
import { gameState } from '../GameState';
import { audioManager } from '../systems/audio/AudioManager';

const S = UI_SCALE;

export class VictoryScene extends Phaser.Scene {
  private menuIndex = 0;
  private menuItems: Phaser.GameObjects.Text[] = [];

  constructor() {
    super('VictoryScene');
  }

  create(): void {
    this.cameras.main.setZoom(ZOOM);
    this.cameras.main.setScroll(-GAME_WIDTH * (ZOOM - 1) / 2, -GAME_HEIGHT * (ZOOM - 1) / 2);
    this.menuIndex = 0;
    this.menuItems = [];
    this.cameras.main.setBackgroundColor(0x112244);
    audioManager.playBgm('victory');

    // Stars effect
    for (let i = 0; i < 30; i++) {
      const star = this.add.circle(
        Math.random() * GAME_WIDTH,
        Math.random() * GAME_HEIGHT,
        2,
        0xffffff,
        0.5 + Math.random() * 0.5
      );
      this.tweens.add({
        targets: star,
        alpha: 0.2,
        duration: 1000 + Math.random() * 2000,
        yoyo: true,
        repeat: -1,
      });
    }

    // Title
    this.add.text(GAME_WIDTH / 2, Math.round(40 * S), t('victory.title'), {
      fontSize: `${Math.round(22 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY, fontStyle: 'bold',
    }).setOrigin(0.5);

    // Narrative message — knowledge restored
    this.add.text(GAME_WIDTH / 2, Math.round(70 * S), t('victory.narrative1'), {
      fontSize: `${Math.round(12 * S)}px`, color: COLORS.TEXT_WHITE, fontFamily: FONT_FAMILY,
      wordWrap: { width: GAME_WIDTH - Math.round(64 * S) },
      align: 'center',
    }).setOrigin(0.5);

    this.add.text(GAME_WIDTH / 2, Math.round(90 * S), t('victory.narrative2'), {
      fontSize: `${Math.round(10 * S)}px`, color: '#88ccff', fontFamily: FONT_FAMILY,
      wordWrap: { width: GAME_WIDTH - Math.round(64 * S) },
      align: 'center',
    }).setOrigin(0.5);

    // Original victory message
    this.add.text(GAME_WIDTH / 2, Math.round(115 * S), t('victory.message'), {
      fontSize: `${Math.round(11 * S)}px`, color: COLORS.TEXT_WHITE, fontFamily: FONT_FAMILY,
      wordWrap: { width: GAME_WIDTH - Math.round(64 * S) },
      align: 'center',
    }).setOrigin(0.5);

    this.add.text(GAME_WIDTH / 2, Math.round(138 * S), t('victory.subtitle'), {
      fontSize: `${Math.round(10 * S)}px`, color: '#88ccff', fontFamily: FONT_FAMILY,
      wordWrap: { width: GAME_WIDTH - Math.round(64 * S) },
      align: 'center',
    }).setOrigin(0.5);

    // NPC congratulatory messages
    const npcMessages = [
      { key: 'victory.owl', color: '#ffdd88' },
      { key: 'victory.kiki', color: '#88ddff' },
      { key: 'victory.gordo', color: '#ff9988' },
    ];
    let npcY = Math.round(165 * S);
    for (const msg of npcMessages) {
      this.add.text(GAME_WIDTH / 2, npcY, t(msg.key), {
        fontSize: `${Math.round(9 * S)}px`, color: msg.color, fontFamily: FONT_FAMILY,
        wordWrap: { width: GAME_WIDTH - Math.round(64 * S) },
        align: 'center',
      }).setOrigin(0.5);
      npcY += Math.round(18 * S);
    }

    // Clear time
    const totalSeconds = Math.floor(gameState.playtime + (Date.now() - gameState.startTime) / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    const timeStr = hours > 0
      ? `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : `${mins}:${String(secs).padStart(2, '0')}`;
    this.add.text(GAME_WIDTH / 2, Math.round(228 * S), t('victory.time', { time: timeStr }), {
      fontSize: `${Math.round(12 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY,
    }).setOrigin(0.5);

    // Difficulty display
    const grade = gameState.player.state.quizDifficulty;
    this.add.text(GAME_WIDTH / 2, Math.round(250 * S), t('victory.difficulty', { grade: t(`grade.${grade}`) }), {
      fontSize: `${Math.round(12 * S)}px`, color: COLORS.TEXT_WHITE, fontFamily: FONT_FAMILY,
    }).setOrigin(0.5);

    // Quiz stats
    const stats = gameState.quizManager.getStats();
    const pct = stats.totalAsked > 0 ? Math.round(stats.totalCorrect / stats.totalAsked * 100) : 0;
    this.add.text(GAME_WIDTH / 2, Math.round(272 * S), t('victory.stats', {
      correct: stats.totalCorrect,
      total: stats.totalAsked,
      pct,
    }), {
      fontSize: `${Math.round(12 * S)}px`, color: COLORS.TEXT_WHITE, fontFamily: FONT_FAMILY,
    }).setOrigin(0.5);

    // Hero
    if (this.textures.exists('hero-walk')) {
      this.add.image(GAME_WIDTH / 2, Math.round(330 * S), 'hero-walk', 0).setScale(3);
    }

    this.add.text(GAME_WIDTH / 2, Math.round(385 * S), t('victory.thanks'), {
      fontSize: `${Math.round(14 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY,
    }).setOrigin(0.5);

    // NG+ / Title Screen menu
    const menuY = Math.round(420 * S);
    const ngPlusText = this.add.text(GAME_WIDTH / 2, menuY, t('victory.ngplus'), {
      fontSize: `${Math.round(12 * S)}px`, color: COLORS.TEXT_YELLOW, fontFamily: FONT_FAMILY,
    }).setOrigin(0.5);
    this.menuItems.push(ngPlusText);

    const titleText = this.add.text(GAME_WIDTH / 2, menuY + Math.round(28 * S), t('victory.titleScreen'), {
      fontSize: `${Math.round(12 * S)}px`, color: COLORS.TEXT_WHITE, fontFamily: FONT_FAMILY,
    }).setOrigin(0.5);
    this.menuItems.push(titleText);

    this.updateMenuSelection();

    this.input.keyboard?.on('keydown-UP', () => {
      this.menuIndex = Math.max(0, this.menuIndex - 1);
      audioManager.playSfx('menu_select');
      this.updateMenuSelection();
    });
    this.input.keyboard?.on('keydown-DOWN', () => {
      this.menuIndex = Math.min(1, this.menuIndex + 1);
      audioManager.playSfx('menu_select');
      this.updateMenuSelection();
    });

    this.input.keyboard?.on('keydown-ENTER', () => this.confirmChoice());
    this.input.keyboard?.on('keydown-Z', () => this.confirmChoice());
  }

  private updateMenuSelection(): void {
    this.menuItems.forEach((item, i) => {
      item.setColor(i === this.menuIndex ? COLORS.TEXT_YELLOW : COLORS.TEXT_WHITE);
    });
  }

  private confirmChoice(): void {
    if (this.menuIndex === 0) {
      // NG+
      gameState.prepareNewGamePlus();
      this.scene.start('TitleScene', { ngPlus: true });
    } else {
      // Title Screen
      this.scene.start('TitleScene');
    }
  }

  shutdown(): void {
    this.input.keyboard?.removeAllListeners();
  }
}
