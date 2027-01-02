//! Values with rules, as Postgres stores them. The rules are checked again when one is read,
//! so a model never holds bare text.

use kernel::{commits::CommitHash, issues::Title, products::ProductName, repos::Repo};
use serde::Serialize;
use serde_json::Value;
use sqlx::{
    Decode, Postgres,
    error::BoxDynError,
    postgres::{PgHasArrayType, PgTypeInfo, PgValueRef},
};

use crate::{decisions::Choice, people::Login};

macro_rules! texts {
    ($($column:ident: $type:ty),+ $(,)?) => {
        $(
            #[derive(Clone, Debug)]
            pub(crate) struct $column($type);

            impl sqlx::Type<Postgres> for $column {
                fn type_info() -> PgTypeInfo {
                    <String as sqlx::Type<Postgres>>::type_info()
                }

                fn compatible(info: &PgTypeInfo) -> bool {
                    <String as sqlx::Type<Postgres>>::compatible(info)
                }
            }

            impl PgHasArrayType for $column {
                fn array_type_info() -> PgTypeInfo {
                    String::array_type_info()
                }
            }

            impl<'r> Decode<'r, Postgres> for $column {
                fn decode(value: PgValueRef<'r>) -> Result<Self, BoxDynError> {
                    let text = <&str as Decode<'r, Postgres>>::decode(value)?;
                    Ok(Self(<$type>::parse(text)?))
                }
            }

            impl From<$column> for $type {
                fn from(column: $column) -> Self {
                    column.0
                }
            }
        )+
    };
}

// Read them in a query as `product as "product: ProductColumn"`.
texts!(
    ChoiceColumn: Choice,
    CommitColumn: CommitHash,
    LoginColumn: Login,
    ProductColumn: ProductName,
    RepoColumn: Repo,
    TitleColumn: Title,
);

pub(crate) fn json(value: impl Serialize) -> sqlx::Result<Value> {
    serde_json::to_value(value).map_err(|error| sqlx::Error::Encode(error.into()))
}
