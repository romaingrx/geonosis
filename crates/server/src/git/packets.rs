//! The lines of the git protocol, see `gitprotocol-common`. Each starts with its length.

use api::runs::REFUSED;

pub(super) const FLUSH: &str = "0000";
pub(super) const DELIMITER: &str = "0001";
/// The characters that hold the length, which counts them too.
pub(super) const LENGTH: usize = 4;

pub(super) fn packet(text: &str) -> String {
    format!("{:04x}{text}", text.len().saturating_add(LENGTH))
}

pub(super) fn error(reason: &str) -> String {
    packet(&format!("ERR {REFUSED}{reason}\n"))
}

pub(super) fn refused_push(name: &str, reason: &str) -> String {
    let report = [
        packet("unpack ok\n"),
        packet(&format!("ng {name} {REFUSED}{reason}\n")),
        FLUSH.to_owned(),
    ]
    .concat();
    // The first band carries the report.
    [&packet(&format!("\u{1}{report}")), FLUSH].concat()
}
