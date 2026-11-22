#
# Copyright (c) 2026 Boeing
#
# This program and the accompanying materials are made
# available under the terms of the Eclipse Public License 2.0
# which is available at https://www.eclipse.org/legal/epl-2.0/
#
# SPDX-License-Identifier: EPL-2.0
#
# Contributors:
#     Boeing - initial API and implementation
#

load("@aspect_bazel_lib//lib:paths.bzl", "to_repository_relative_path")

_ATTRS = {
    "srcs": attr.label_list(
        allow_files = True,
    ),
    "applic_config": attr.label(allow_single_file = True),
    "begin_comment_syntax": attr.string_list(doc = """
     This field is optional.
     This field is for setting the begin comment syntax to parse files with.
     The PLE tool has built in defaults for some popular file extensions.
     """),
    "end_comment_syntax": attr.string_list(doc = """
     This field is optional.
     This field is for setting the end comment syntax to parse files with.
     The PLE tool has built in defaults for some popular file extensions.
     """),
}

def _output_relative_path(ctx, file):
    # Use repo-relative path for same-repo files so external-repo builds (e.g. @rules_osee)
    # do not pass "../<repo>/" from short_path into declare_file.
    same_repo = file.owner != None and file.owner.repo_name == ctx.label.repo_name
    if same_repo:
        repo_rel = to_repository_relative_path(file)
        pkg = ctx.label.package
        if pkg:
            pkg_prefix = pkg + "/"
            if repo_rel.startswith(pkg_prefix):
                return repo_rel[len(pkg_prefix):]
        return repo_rel
    if file.short_path.startswith("../"):
        return file.short_path[3:]
    return file.short_path

def _apply_applicability_impl(ctx):
    pleinfo = ctx.toolchains["@rules_osee//ple:toolchain_type"].pleinfo
    executable = pleinfo.tool_files if pleinfo.tool_files else pleinfo.target_tool_path

    if len(ctx.attr.begin_comment_syntax) > 1:
        fail("Length of begin comment syntax is too long")
    if len(ctx.attr.end_comment_syntax) > 1:
        fail("Length of end comment syntax is too long")

    outputs = []
    for src in ctx.attr.srcs:
        for file in src.files.to_list():
            output = ctx.actions.declare_file(_output_relative_path(ctx, file))
            outputs.append(output)

            args = ctx.actions.args()
            args.add("compile")
            args.add("file")
            args.add("-a", ctx.file.applic_config.path)
            args.add("-s", file.path)
            args.add("-o", output.dirname)
            if len(ctx.attr.begin_comment_syntax) > 0:
                args.add("-b", ctx.attr.begin_comment_syntax[0])
            if len(ctx.attr.end_comment_syntax) > 0:
                args.add("-e", ctx.attr.end_comment_syntax[0])
            args.add("--use-direct-output")
            args.add("--no-write-config-folder")

            ctx.actions.run(
                inputs = [file, ctx.file.applic_config],
                outputs = [output],
                arguments = [args],
                toolchain = "@rules_osee//ple:toolchain_type",
                progress_message = "Processing %{label}'s applicability. File: %{input}",
                executable = executable,
                mnemonic = "PLEPreProcess",
            )

    return [
        DefaultInfo(
            files = depset(outputs),
        ),
        OutputGroupInfo(
            ple_files = depset(outputs),
            bat_files = depset(outputs),
        ),
    ]

apply_applicability = rule(
    implementation = _apply_applicability_impl,
    attrs = _ATTRS,
    toolchains = ["@rules_osee//ple:toolchain_type"],
)
