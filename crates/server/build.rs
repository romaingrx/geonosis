fn main() {
    // `migrate!` does not see a new file by itself.
    println!("cargo:rerun-if-changed=migrations");
}
