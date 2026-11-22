/*
 * Copyright (c) 2026 Boeing
 *
 * This program and the accompanying materials are made
 * available under the terms of the Eclipse Public License 2.0
 * which is available at https://www.eclipse.org/legal/epl-2.0/
 *
 * SPDX-License-Identifier: EPL-2.0
 *
 * Contributors:
 *     Boeing - initial API and implementation
 */

#include <assert.h>

int add_one(int value);
int add_two(int value);

int main(void) {
    assert(add_one(1) == 2);
    assert(add_two(1) == 3);
    return 0;
}
