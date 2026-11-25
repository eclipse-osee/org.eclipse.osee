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

load(":repositories.bzl", "DEFAULT_PLE_REPOSITORY", "DEFAULT_PLE_VERSION", "ple_register_toolchains")
load("@rules_osee//ple/private:ple_versions.bzl", "normalize_ple_version")

def _toolchain_extension(module_context):
    registrations = {}
    for module in module_context.modules:
        for toolchain in module.tags.toolchain:
            if toolchain.name != DEFAULT_PLE_REPOSITORY and not module.is_root:
                fail("Only the root module may provide a name for the ple toolchain.")

            normalized_version = normalize_ple_version(toolchain.ple_version)
            reg = struct(
                ple_version = normalized_version,
                ple_urls = tuple(toolchain.ple_urls),
                sha256s = dict(toolchain.sha256s),
            )
            if toolchain.name in registrations.keys():
                if toolchain.name == DEFAULT_PLE_REPOSITORY:
                    continue
                if reg == registrations[toolchain.name]:
                    continue
                fail("Multiple conflicting toolchain definitions declared for the ple tool.")
            else:
                registrations[toolchain.name] = reg

    for name, reg in registrations.items():
        kwargs = {
            "name": name,
            "ple_version": reg.ple_version,
            "register": False,
        }
        if reg.ple_urls:
            kwargs["ple_urls"] = list(reg.ple_urls)
        if reg.sha256s:
            kwargs["sha256s"] = reg.sha256s
        ple_register_toolchains(**kwargs)

ple = module_extension(
    implementation = _toolchain_extension,
    tag_classes = {
        "toolchain": tag_class(attrs = {
            "name": attr.string(
                default = DEFAULT_PLE_REPOSITORY,
            ),
            "ple_version": attr.string(
                default = DEFAULT_PLE_VERSION,
            ),
            "ple_urls": attr.string_list(),
            "sha256s": attr.string_dict(),
        }),
    },
)
