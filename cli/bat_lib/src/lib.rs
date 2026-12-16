use anyhow::Context;
use applicability_parser_config::{get_config_from_file, get_config_from_file_with_syntax};
use applicability_sanitization::v2::{
    SanitizeApplicabilityExternalError, SanitizeApplicabilityInternalError, SanitizeApplicabilityV2,
};
use applicability_tokens_to_ast::tree::ApplicabilityExprKind;
use bill_of_features::{BillOfFeatures, BillOfFeaturesEnum, read_multiple_bill_of_features};
use clap::Parser;
use clap_verbosity_flag::{Verbosity, WarnLevel};
use common_path::common_path;
use doc_definitions::{applicability_definitions, supported_file_types};
use std::{
    collections::HashMap,
    fs::{self, create_dir_all},
    path::{Path, PathBuf},
    thread,
};
use tracing::info;

#[derive(Parser, Debug)]
#[clap(
    author = "Luciano Vaglienti",
    version,
    about = BatCliOptions::about()
)]
pub struct BatCliOptions {
    #[command(flatten)]
    pub options: BatInternalCliOptions,
}

impl BatCliOptions {
    pub fn about() -> String {
        "".to_string()
            + r#"Block Applicability Tool(BAT)
----------------------------------------------------{n}"#
            + &BatInternalCliOptions::bat_about()
    }
}

#[derive(Parser, Debug)]
#[command(
    author = "Luciano Vaglienti",
    version,
    verbatim_doc_comment,
    name = "file",
    about = BatInternalCliOptions::base_about()
)]
pub struct BatInternalCliOptions {
    /// Config file containing the valid applicabilities,configurations, and substitutions.
    /// An example:
    ///[
    ///     {
    ///         "name":"PRODUCT_A",
    ///         "group":"abGroup",
    ///         "features":["ENGINE_5=A2543","JHU_CONTROLLER=Excluded","ROBOT_ARM_LIGHT=Excluded","ROBOT_SPEAKER=SPKR_A"],
    ///         "substitutions":[
    ///             {"matchText":"SOME_SUBSTITUTION","substitute":"SOME NEW TEXT CONTENT"}
    ///         ]
    ///     },
    ///     {
    ///         "name":"PRODUCT_B",
    ///         "group":"abGroup",
    ///         "features":["ENGINE_5=A2543","JHU_CONTROLLER=Included","ROBOT_ARM_LIGHT=Included","ROBOT_SPEAKER=SPKR_A"]
    ///     },
    ///     {
    ///         "name":"abGroup",
    ///         "configs":["PRODUCT_A","PRODUCT_B"],
    ///         "features":["ENGINE_5=A2543","JHU_CONTROLLER=Included","ROBOT_ARM_LIGHT=Included","ROBOT_SPEAKER=SPKR_A"]
    ///     },
    ///     {
    ///         "name":"PRODUCT_D",
    ///         "group":"",
    ///         "features":["ENGINE_5=B5543","JHU_CONTROLLER=Excluded","ROBOT_ARM_LIGHT=Excluded","ROBOT_SPEAKER=SPKR_B"]
    ///     },
    ///     {
    ///         "name":"PRODUCT_C",
    ///         "group":"",
    ///         "features":["ENGINE_5=A2543","JHU_CONTROLLER=Included","ROBOT_ARM_LIGHT=Excluded","ROBOT_SPEAKER=SPKR_B"]
    ///     }
    ///]
    #[clap(short, long, verbatim_doc_comment)]
    applicability_config: std::path::PathBuf,

    /// The output directory for processed files.
    #[clap(short, long)]
    out_dir: std::path::PathBuf,

    /// The input files to pre-process
    #[clap(short, long, value_delimiter = ',', value_terminator = ";")]
    srcs: Vec<std::path::PathBuf>,

    /// Override start comment syntax if the file type is not already natively supported.
    /// For a C style language, you should opt for // or if you are intending to use multi-line,
    /// use /*
    #[clap(short, long, verbatim_doc_comment)]
    begin_comment_syntax: Option<String>,

    /// Override end comment syntax if the file type is not already natively supported.
    /// For a C style language you should not fill this out, unless you are intending to use multi-line, in which case
    /// you should use */
    #[clap(short, long, default_value = None, verbatim_doc_comment)]
    end_comment_syntax: Option<String>,

    /// Use output directly as specified instead of looking for a common path
    #[clap(short, long, verbatim_doc_comment)]
    use_direct_output: bool,

    /// Do not write the processed files to a directory in {out_dir}/config/{config_name}
    #[clap(short, long, verbatim_doc_comment)]
    no_write_config_folder: bool,

    ///Verbosity of output, defaults to warnings and errors.
    /// -q will have no output
    /// -v will show warnings,info and errors
    /// -vv will show warnings,info,errors, and debug
    /// -vvv will show warnings,info,errors, debug and trace output
    #[command(flatten)]
    pub verbose: Verbosity<WarnLevel>,
}

impl BatInternalCliOptions {
    pub fn base_about() -> String {
        "".to_string()
            + r#"Process Applicability tags on a given file or set of files for 1 or more configurations present in a multi-bill of features file."#
    }
    pub fn bat_about() -> String {
        Self::base_about() + applicability_definitions() + supported_file_types()
    }
}

struct PlannedTarget<'a> {
    config: &'a BillOfFeaturesEnum,
    out_path: PathBuf,
}

struct PlannedFileJob<'a> {
    input: &'a PathBuf,
    targets: Vec<PlannedTarget<'a>>,
}

pub fn perform_block_applicability(args: BatInternalCliOptions) -> anyhow::Result<()> {
    let begin_syntax = args.begin_comment_syntax.as_deref().unwrap_or("");
    let end_syntax = args.end_comment_syntax.as_deref().unwrap_or("");
    if !end_syntax.is_empty() && begin_syntax.is_empty() {
        anyhow::bail!("--end-comment-syntax requires --begin-comment-syntax");
    }

    let applic_config = read_multiple_bill_of_features(args.applicability_config.clone())
        .with_context(|| {
            format!(
                "Failed to read applicability config {}",
                args.applicability_config.display()
            )
        })?;

    create_starting_output_directory_structure(args.out_dir.as_path())?;
    let canonical_out_dir = find_starting_output_directory(args.out_dir.as_path())?;

    let planned_jobs = plan_output_jobs(
        &canonical_out_dir,
        &args.srcs,
        &applic_config,
        args.use_direct_output,
        args.no_write_config_folder,
    )?;

    let results = thread::scope(|scope| -> Vec<anyhow::Result<()>> {
        let handles: Vec<_> = planned_jobs
            .iter()
            .map(|job| scope.spawn(move || process_input_file(job, begin_syntax, end_syntax)))
            .collect();

        handles
            .into_iter()
            .map(|handle| match handle.join() {
                Ok(res) => res,
                Err(_) => Err(anyhow::anyhow!(
                    "Worker thread panicked while processing applicability"
                )),
            })
            .collect()
    });

    for result in results {
        result?;
    }
    Ok(())
}

fn plan_output_jobs<'a>(
    canonical_out_dir: &Path,
    srcs: &'a [PathBuf],
    configs: &'a [BillOfFeaturesEnum],
    use_direct_output: bool,
    no_write_config_folder: bool,
) -> anyhow::Result<Vec<PlannedFileJob<'a>>> {
    let mut seen_outputs: HashMap<PathBuf, (PathBuf, String)> = HashMap::new();
    let mut jobs = Vec::with_capacity(srcs.len());

    for input in srcs {
        let mut targets = Vec::with_capacity(configs.len());
        for config in configs {
            let out_path = resolve_output_path(
                canonical_out_dir,
                input,
                config,
                use_direct_output,
                no_write_config_folder,
            )?;
            if let Some((prev_input, prev_config)) = seen_outputs.insert(
                out_path.clone(),
                (input.clone(), config.get_name().to_owned()),
            ) {
                anyhow::bail!(
                    "Output path collision at {}: ({}, config '{}') collides with ({}, config '{}')",
                    out_path.display(),
                    input.display(),
                    config.get_name(),
                    prev_input.display(),
                    prev_config
                );
            }
            targets.push(PlannedTarget { config, out_path });
        }
        jobs.push(PlannedFileJob { input, targets });
    }

    Ok(jobs)
}

fn process_input_file(
    job: &PlannedFileJob<'_>,
    begin_syntax: &str,
    end_syntax: &str,
) -> anyhow::Result<()> {
    info!("Processing input {}", job.input.display());
    let file_contents = fs::read_to_string(job.input)
        .with_context(|| format!("Failed to read input file {}", job.input.display()))?;
    let raw_ast = if begin_syntax.is_empty() {
        get_config_from_file(job.input)(file_contents.as_str())
    } else {
        get_config_from_file_with_syntax(job.input, begin_syntax, end_syntax)(
            file_contents.as_str(),
        )
    }
    .map_err(|err| anyhow::anyhow!("{err}"))
    .with_context(|| {
        format!(
            "Failed to parse applicability tags in {}",
            job.input.display()
        )
    })?;

    let ast: Vec<ApplicabilityExprKind<String>> = raw_ast.into_iter().map(Into::into).collect();
    let ast_ref = &ast;

    let results = thread::scope(|scope| -> Vec<anyhow::Result<()>> {
        let handles: Vec<_> = job
            .targets
            .iter()
            .map(|target| {
                scope.spawn(move || -> anyhow::Result<()> {
                    let sanitized = sanitize_ast(ast_ref, target.config, job.input)?;
                    write_sanitized_output(&target.out_path, &sanitized)
                })
            })
            .collect();

        handles
            .into_iter()
            .map(|handle| match handle.join() {
                Ok(inner) => inner,
                Err(_) => Err(anyhow::anyhow!(
                    "Worker thread panicked while sanitizing {}",
                    job.input.display()
                )),
            })
            .collect()
    });

    for res in results {
        res?;
    }
    Ok(())
}

fn sanitize_ast(
    ast: &[ApplicabilityExprKind<String>],
    config: &BillOfFeaturesEnum,
    input: &Path,
) -> anyhow::Result<String> {
    let substitutions = config.clone().get_substitutions().unwrap_or_default();
    let group = config.get_parent_group().map(|x| x.to_string());
    let configs: Vec<String> = config.get_configs().iter().map(|x| x.to_string()).collect();

    let mut output = String::new();
    for node in ast {
        match node.sanitize(
            config.get_features(),
            config.get_name(),
            &substitutions,
            group.as_ref(),
            Some(configs.as_slice()),
            Some(false),
            &[],
        ) {
            Ok(chunk) => output.push_str(&chunk),
            Err(err) if is_only_no_tag_found(&err) => {}
            Err(err) => {
                anyhow::bail!(
                    "Failed to sanitize {} for config '{}': {}",
                    input.display(),
                    config.get_name(),
                    format_sanitize_errors(&err)
                );
            }
        }
    }
    Ok(output)
}

fn is_only_no_tag_found(err: &SanitizeApplicabilityExternalError<String>) -> bool {
    !err.errors.is_empty()
        && err
            .errors
            .iter()
            .all(|e| matches!(e, SanitizeApplicabilityInternalError::NoTagFound))
}

fn format_sanitize_errors(err: &SanitizeApplicabilityExternalError<String>) -> String {
    if err.errors.is_empty() {
        return "unknown sanitization error".to_owned();
    }
    err.errors
        .iter()
        .map(ToString::to_string)
        .collect::<Vec<_>>()
        .join("; ")
}

fn write_sanitized_output(out_path: &Path, content: &str) -> anyhow::Result<()> {
    let parent = out_path.parent().with_context(|| {
        format!(
            "Output path has no parent directory: {}",
            out_path.display()
        )
    })?;
    create_dir_all(parent)
        .with_context(|| format!("Failed to create directory {}", parent.display()))?;
    fs::write(out_path, content)
        .with_context(|| format!("Failed to write output file {}", out_path.display()))?;
    Ok(())
}

fn resolve_output_path(
    canonical_out_dir: &Path,
    input: &Path,
    config: &BillOfFeaturesEnum,
    use_direct_output: bool,
    should_not_write_config_folder: bool,
) -> anyhow::Result<PathBuf> {
    let mut out_path = if should_not_write_config_folder {
        canonical_out_dir.to_path_buf()
    } else {
        canonical_out_dir.join("config").join(config.get_name())
    };

    if use_direct_output {
        let file_name = input
            .file_name()
            .with_context(|| format!("Input path has no file name: {}", input.display()))?;
        out_path.push(file_name);
        return Ok(out_path);
    }

    let canonical_input = find_starting_input_directory(input)?;
    let prefix = common_path(&canonical_input, &out_path).with_context(|| {
        format!(
            "Failed to find common path between input {} and output directory {}",
            canonical_input.display(),
            out_path.display()
        )
    })?;
    let relative = canonical_input.strip_prefix(&prefix).with_context(|| {
        format!(
            "Failed to strip common prefix {} from input {}",
            prefix.display(),
            canonical_input.display()
        )
    })?;
    out_path.push(relative);
    Ok(out_path)
}

#[tracing::instrument(err)]
fn create_starting_output_directory_structure(out_dir: &Path) -> Result<(), anyhow::Error> {
    create_dir_all(out_dir)
        .with_context(|| format!("Failed to create output directory {out_dir:#?}!"))
}

#[tracing::instrument(err)]
fn find_starting_output_directory(out_dir: &Path) -> Result<PathBuf, anyhow::Error> {
    fs::canonicalize(out_dir)
        .with_context(|| format!("Error finding output directory {out_dir:#?}"))
}

#[tracing::instrument(err)]
fn find_starting_input_directory(input: &Path) -> Result<PathBuf, anyhow::Error> {
    fs::canonicalize(input).with_context(|| {
        format!("Error finding input file {input:#?} . You should check to see if the file exists.")
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static TEST_COUNTER: AtomicU64 = AtomicU64::new(0);

    struct TempTestDir {
        path: PathBuf,
    }

    impl TempTestDir {
        fn new(name: &str) -> Self {
            let id = TEST_COUNTER.fetch_add(1, Ordering::Relaxed);
            let path = std::env::temp_dir().join(format!(
                "osee_bat_lib_test_{}_{}_{}",
                name,
                std::process::id(),
                id
            ));
            let _ = fs::remove_dir_all(&path);
            fs::create_dir_all(&path).expect("create temp test dir");
            Self { path }
        }

        fn path(&self) -> &Path {
            &self.path
        }
    }

    impl Drop for TempTestDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    fn write_test_file(path: &Path, contents: &str) {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).expect("create parent dirs");
        }
        fs::write(path, contents).expect("write test file");
    }

    fn single_product_a_config() -> &'static str {
        r#"[
            {
                "name": "PRODUCT_A",
                "group": "abGroup",
                "features": [
                    "ENGINE_5=A2543",
                    "JHU_CONTROLLER=Excluded",
                    "ROBOT_ARM_LIGHT=Excluded",
                    "ROBOT_SPEAKER=SPKR_A"
                ],
                "substitutions": []
            }
        ]"#
    }

    fn run_bat(args: &[&str]) -> anyhow::Result<()> {
        let mut argv = vec!["bat"];
        argv.extend_from_slice(args);
        let opts = BatInternalCliOptions::try_parse_from(argv)?;
        perform_block_applicability(opts)
    }

    #[test]
    fn deterministic_single_config_and_not_else_semantics() {
        let dir = TempTestDir::new("not_else");
        let cfg_path = dir.path().join("configs.json");
        let md_path = dir.path().join("sample.md");
        let out_dir = dir.path().join("out");

        write_test_file(
            &cfg_path,
            r#"[
                {
                    "name": "PRODUCT_A",
                    "group": "abGroup",
                    "features": ["FEATURE_A=Excluded"],
                    "substitutions": []
                },
                {
                    "name": "PRODUCT_C",
                    "group": "",
                    "features": ["FEATURE_A=Included"],
                    "substitutions": []
                }
            ]"#,
        );
        write_test_file(
            &md_path,
            concat!(
                "`` Configuration Not[PRODUCT_C] ``\n",
                "not_c\n",
                "`` Configuration Else ``\n",
                "is_c\n",
                "`` End Configuration ``\n",
                "`` Feature Not[FEATURE_A] ``\n",
                "not_feat_a\n",
                "`` Feature Else ``\n",
                "has_feat_a\n",
                "`` End Feature ``\n",
                "`` ConfigurationGroup Not[abGroup] ``\n",
                "not_ab\n",
                "`` ConfigurationGroup Else ``\n",
                "in_ab\n",
                "`` End ConfigurationGroup ``\n",
                "`` Feature[FEATURE_A=Excluded] ``\n",
                "before\n",
                "`` Configuration Not[PRODUCT_C] ``\n",
                "inner_not_c\n",
                "`` Configuration Else ``\n",
                "inner_is_c\n",
                "`` End Configuration ``\n",
                "after\n",
                "`` End Feature ``\n",
            ),
        );

        run_bat(&[
            "-a",
            cfg_path.to_str().unwrap(),
            "-o",
            out_dir.to_str().unwrap(),
            "-s",
            md_path.to_str().unwrap(),
        ])
        .expect("sanitization should succeed");

        let a_out = fs::read_to_string(out_dir.join("config/PRODUCT_A/sample.md")).unwrap();
        assert_eq!(
            a_out,
            "not_c\nnot_feat_a\nin_ab\nbefore\ninner_not_c\nafter\n"
        );

        let c_out = fs::read_to_string(out_dir.join("config/PRODUCT_C/sample.md")).unwrap();
        assert_eq!(c_out, "is_c\nhas_feat_a\nnot_ab\n");
    }

    #[test]
    fn parse_error_fails_without_writing_empty_output() {
        let dir = TempTestDir::new("parse_err");
        let cfg_path = dir.path().join("config.json");
        let md_path = dir.path().join("broken.md");
        let out_dir = dir.path().join("out");

        write_test_file(&cfg_path, single_product_a_config());
        write_test_file(
            &md_path,
            "`` Feature[ENGINE_5=A2543] ``\nbody\n`` End Configuration ``\n",
        );

        let result = run_bat(&[
            "-a",
            cfg_path.to_str().unwrap(),
            "-o",
            out_dir.to_str().unwrap(),
            "-s",
            md_path.to_str().unwrap(),
            "--use-direct-output",
            "--no-write-config-folder",
        ]);
        assert!(result.is_err());
        assert!(!out_dir.join("broken.md").exists());
    }

    #[test]
    fn missing_substitution_fails_without_writing_empty_output() {
        let dir = TempTestDir::new("sub_err");
        let cfg_path = dir.path().join("config.json");
        let md_path = dir.path().join("missing_sub.md");
        let out_dir = dir.path().join("out");

        write_test_file(&cfg_path, single_product_a_config());
        write_test_file(&md_path, "prefix ``Eval[MISSING_SUB]`` suffix\n");

        let result = run_bat(&[
            "-a",
            cfg_path.to_str().unwrap(),
            "-o",
            out_dir.to_str().unwrap(),
            "-s",
            md_path.to_str().unwrap(),
            "--use-direct-output",
            "--no-write-config-folder",
        ]);
        assert!(result.is_err());
        assert!(!out_dir.join("missing_sub.md").exists());
    }

    #[test]
    fn multi_config_with_no_write_config_folder_returns_collision_error() {
        let dir = TempTestDir::new("collision_cfg");
        let cfg_path = dir.path().join("configs.json");
        let md_path = dir.path().join("doc.md");
        let out_dir = dir.path().join("out");

        write_test_file(
            &cfg_path,
            r#"[
                {"name": "PRODUCT_A", "group": "", "features": [], "substitutions": []},
                {"name": "PRODUCT_B", "group": "", "features": [], "substitutions": []}
            ]"#,
        );
        write_test_file(&md_path, "plain\n");

        let err = run_bat(&[
            "-a",
            cfg_path.to_str().unwrap(),
            "-o",
            out_dir.to_str().unwrap(),
            "-s",
            md_path.to_str().unwrap(),
            "--no-write-config-folder",
            "--use-direct-output",
        ])
        .unwrap_err();
        assert!(err.to_string().contains("Output path collision"));
        assert!(!out_dir.join("doc.md").exists());
    }

    #[test]
    fn multi_src_with_use_direct_output_returns_collision_error() {
        let dir = TempTestDir::new("collision_src");
        let cfg_path = dir.path().join("config.json");
        let src_a = dir.path().join("a/dup.md");
        let src_b = dir.path().join("b/dup.md");
        let out_dir = dir.path().join("out");

        write_test_file(&cfg_path, single_product_a_config());
        write_test_file(&src_a, "first\n");
        write_test_file(&src_b, "second\n");

        let err = run_bat(&[
            "-a",
            cfg_path.to_str().unwrap(),
            "-o",
            out_dir.to_str().unwrap(),
            "-s",
            &format!("{},{}", src_a.display(), src_b.display()),
            "--use-direct-output",
            "--no-write-config-folder",
        ])
        .unwrap_err();
        assert!(err.to_string().contains("Output path collision"));
        assert!(!out_dir.join("dup.md").exists());
    }

    #[test]
    fn custom_comment_syntax_single_line_and_multiline_and_default_detection() {
        let dir = TempTestDir::new("comment_override");
        let cfg_path = dir.path().join("config.json");
        let dsl_sl = dir.path().join("custom_sl.dsl");
        let dsl_ml = dir.path().join("custom_ml.dsl");
        let md_path = dir.path().join("auto.md");
        let out_dir = dir.path().join("out");

        write_test_file(&cfg_path, single_product_a_config());
        write_test_file(
            &dsl_sl,
            ";; Feature[ENGINE_5=A2543]\nkeep_sl\n;; End Feature\n;; Feature[JHU_CONTROLLER]\ndrop_sl\n;; End Feature\n",
        );
        write_test_file(
            &dsl_ml,
            "/* Feature[ENGINE_5=A2543] */\nkeep_ml\n/* End Feature */\n/* Feature[JHU_CONTROLLER] */\ndrop_ml\n/* End Feature */\n",
        );
        write_test_file(
            &md_path,
            "`` Feature[ENGINE_5=A2543] ``\nkeep_md\n`` End Feature ``\n",
        );

        run_bat(&[
            "-a",
            cfg_path.to_str().unwrap(),
            "-o",
            out_dir.to_str().unwrap(),
            "-s",
            dsl_sl.to_str().unwrap(),
            "-b",
            ";;",
            "--use-direct-output",
            "--no-write-config-folder",
        ])
        .expect("single-line custom syntax should succeed");
        assert_eq!(
            fs::read_to_string(out_dir.join("custom_sl.dsl")).unwrap(),
            "keep_sl\n"
        );

        run_bat(&[
            "-a",
            cfg_path.to_str().unwrap(),
            "-o",
            out_dir.to_str().unwrap(),
            "-s",
            dsl_ml.to_str().unwrap(),
            "-b",
            "/*",
            "-e",
            "*/",
            "--use-direct-output",
            "--no-write-config-folder",
        ])
        .expect("multi-line custom syntax should succeed");
        assert_eq!(
            fs::read_to_string(out_dir.join("custom_ml.dsl")).unwrap(),
            "keep_ml\n"
        );

        run_bat(&[
            "-a",
            cfg_path.to_str().unwrap(),
            "-o",
            out_dir.to_str().unwrap(),
            "-s",
            md_path.to_str().unwrap(),
            "--use-direct-output",
            "--no-write-config-folder",
        ])
        .expect("default .md auto-detection should succeed without -b");
        assert_eq!(
            fs::read_to_string(out_dir.join("auto.md")).unwrap(),
            "keep_md\n"
        );

        let err = run_bat(&[
            "-a",
            cfg_path.to_str().unwrap(),
            "-o",
            out_dir.to_str().unwrap(),
            "-s",
            md_path.to_str().unwrap(),
            "-e",
            "*/",
        ])
        .unwrap_err();
        assert!(err.to_string().contains("--begin-comment-syntax"));
    }
}
