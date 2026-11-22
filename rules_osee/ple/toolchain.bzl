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

PleInfo = provider(
    fields = {
        "target_tool_path": "Path to the ple executable",
        "tool_files": "Executable File for ple when provided via target_tool, or None",
        "ple_features": "Features the ple tool supports (used for compatibility checking).",
    },
)

def _ple_toolchain_impl(ctx):
    if ctx.attr.target_tool and ctx.attr.target_tool_path:
        fail("Can only set one of target_tool and target_tool_path.")
    if not ctx.attr.target_tool and not ctx.attr.target_tool_path:
        fail("Must set one of target_tool and target_tool_path.")

    if ctx.attr.target_tool:
        tool_file = ctx.file.target_tool
        target_tool_path = tool_file.path
        tool_files = [tool_file]
    else:
        tool_file = None
        target_tool_path = ctx.attr.target_tool_path
        tool_files = []

    template_variables = platform_common.TemplateVariableInfo({"PLE_PATH": target_tool_path})
    default = DefaultInfo(
        files = depset(tool_files),
        runfiles = ctx.runfiles(files = tool_files),
    )

    pleinfo = PleInfo(
        target_tool_path = target_tool_path,
        tool_files = tool_file,
        ple_features = ctx.attr.ple_features,
    )

    toolchain_info = platform_common.ToolchainInfo(
        pleinfo = pleinfo,
        template_variables = template_variables,
        default = default,
    )
    return [
        default,
        toolchain_info,
        template_variables,
    ]

ple_toolchain = rule(
    implementation = _ple_toolchain_impl,
    attrs = {
        "target_tool": attr.label(
            executable = True,
            cfg = "exec",
            allow_single_file = True,
        ),
        "target_tool_path": attr.string(),
        "ple_features": attr.string_list(),
    },
)
