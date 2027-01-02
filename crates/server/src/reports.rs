use std::fmt::Display;

#[expect(clippy::print_stderr, reason = "the operator reads the standard error")]
pub(crate) fn report(error: &(impl Display + ?Sized)) {
    eprintln!("{error}");
}
