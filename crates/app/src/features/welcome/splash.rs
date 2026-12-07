//! 0xenz0-dev Shell: the welcome's entrance, replayed on every cold start
//! once setup is done. The banner writes itself in, the mark throws its
//! sparks, "Ready_" springs in, and the screen dissolves into the restored
//! workspace. It takes no input; Esc (CloseOverlay) skips it.

use gpui_kit::*;

use super::{finale, view};
use crate::shared::banner::{self, BannerConfig};
use crate::shared::ui;

/// The entrance ended: the screen can go.
pub struct SplashDone;

pub struct SplashView {
    banner: BannerConfig,
    _done: Task<()>,
}

impl EventEmitter<SplashDone> for SplashView {}

impl SplashView {
    pub fn new(cx: &mut Context<Self>) -> Self {
        let done = cx.spawn(async move |this, cx| {
            cx.background_executor().timer(finale::FINALE).await;
            let _ = this.update(cx, |_, cx| cx.emit(SplashDone));
        });
        Self {
            banner: banner::read_config(&pi_rpc::resolve_homes().config),
            _done: done,
        }
    }
}

impl Render for SplashView {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let macos = cfg!(target_os = "macos");
        let screen = div()
            .id("splash")
            .absolute()
            .left_0()
            .right_0()
            .bottom_0()
            .top(rems(if macos { 0. } else { view::TITLE_BAR / 16. }))
            .occlude()
            .bg(ui::screen_bg())
            .child(view::glow(finale::glow_top()));
        finale::play(screen, self.banner)
    }
}
